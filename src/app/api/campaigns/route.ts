import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { route, ok, body, bad, forbidden } from "@/lib/http";
import { requireUser, audit } from "@/lib/auth";
import { CampaignInput, toRow, validateRow, estimate } from "@/lib/campaigns";
import { getSettings } from "@/lib/config";
import { ensureWallet, post } from "@/lib/wallet";

export const GET = route(async (req) => {
  const u = await requireUser(req);
  const rows = await db.select().from(schema.campaigns).where(eq(schema.campaigns.advertiserId, u.id)).orderBy(desc(schema.campaigns.createdAt));
  return ok({ campaigns: rows });
});

export const POST = route(async (req) => {
  const u = await requireUser(req);
  if (!u.isAdvertiser) throw forbidden("Set up your business profile first.");
  const d = await body(req, CampaignInput.extend({ submit: z.boolean().default(false) }));
  const s = await getSettings();
  const row = { ...toRow(d, u.id), cpm: s.defaultCpm };
  const err = validateRow(row, s.minCampaignBudget);
  if (err) throw bad(err);
  const total = row.mediaBudget + row.creatorBudget + row.rewardBudget;

  const c = await db.transaction(async (tx) => {
    const [c] = await tx.insert(schema.campaigns).values({ ...row, status: d.submit ? "PENDING_REVIEW" : "DRAFT" }).returning();
    if (d.submit) {
      const w = await ensureWallet(u.id, tx);
      if (w.balance < total) throw bad(`Add ₹${((total - w.balance) / 100).toLocaleString("en-IN")} to your wallet to launch this campaign.`);
      await post(tx, w.id, -total, "CAMPAIGN_HOLD", `Budget reserved: ${c.title}`, { type: "campaign", id: c.id });
    }
    return c;
  });
  await audit(u.id, d.submit ? "campaign.submitted" : "campaign.drafted", c.id, { total });
  return ok({ campaign: c, estimate: await estimate(row) }, 201);
});
