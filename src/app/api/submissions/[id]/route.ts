import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok, body, bad, notFound, forbidden } from "@/lib/http";
import { requireUser, audit } from "@/lib/auth";
import { getSettings } from "@/lib/config";
import { ensureWallet, platformWallet, post, addPending } from "@/lib/wallet";

export const POST = route(async (req, { params }) => {
  const { id } = await params;
  const u = await requireUser(req);
  const sub = await db.query.submissions.findFirst({ where: eq(schema.submissions.id, id) });
  if (!sub) throw notFound();
  const c = (await db.query.campaigns.findFirst({ where: eq(schema.campaigns.id, sub.campaignId) }))!;
  if (c.advertiserId !== u.id) throw forbidden();
  if (sub.status !== "PENDING") throw bad("This submission was already reviewed.");
  const d = await body(req, z.object({ approve: z.boolean(), feedback: z.string().max(500).optional() }));
  const p = await db.query.posts.findFirst({ where: eq(schema.posts.id, sub.postId) });
  if (d.approve && p?.status === "PROCESSING") throw bad("The video is still processing. Try again in a minute.");
  const s = await getSettings();

  await db.transaction(async (tx) => {
    await tx.update(schema.submissions).set({ status: d.approve ? "APPROVED" : "REJECTED", feedback: d.feedback ?? null }).where(eq(schema.submissions.id, id));
    await tx.update(schema.posts).set({ status: d.approve ? "PUBLISHED" : "REJECTED" }).where(eq(schema.posts.id, sub.postId));
    // Fixed-fee campaigns pay once on approval.
    if (d.approve && c.creatorModel === "FIXED") {
      const fresh = (await tx.query.campaigns.findFirst({ where: eq(schema.campaigns.id, c.id) }))!;
      const gross = Math.min(fresh.creatorRate, fresh.creatorBudget - fresh.creatorSpent);
      if (gross > 0) {
        const fee = Math.round((gross * s.creatorFeePct) / 100);
        const cw = await ensureWallet(sub.creatorId, tx);
        await addPending(tx, cw.id, gross - fee, "CREATOR_EARNING", `${c.title}: approved post`, new Date(Date.now() + s.earningHoldDays * 864e5), { type: "submission", id });
        if (fee) await post(tx, (await platformWallet(tx)).id, fee, "PLATFORM_FEE", `Creator marketplace fee: ${c.title}`, { type: "campaign", id: c.id });
        await tx.update(schema.campaigns).set({ creatorSpent: sql`${schema.campaigns.creatorSpent} + ${gross}`, feesCharged: sql`${schema.campaigns.feesCharged} + ${fee}` }).where(eq(schema.campaigns.id, c.id));
        await tx.update(schema.submissions).set({ earnedGross: gross, fixedPaid: true }).where(eq(schema.submissions.id, id));
      }
    }
  });
  await audit(u.id, d.approve ? "submission.approved" : "submission.rejected", id);
  return ok({ ok: true });
});
