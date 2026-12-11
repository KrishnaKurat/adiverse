import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok, body, bad, notFound, forbidden, fingerprint } from "@/lib/http";
import { requireUser, audit } from "@/lib/auth";
import { getSettings } from "@/lib/config";
import { ensureWallet, platformWallet, post, addPending } from "@/lib/wallet";
import { settleCampaign } from "@/lib/settle";
import { rateLimit } from "@/lib/redis";

const C = schema.campaigns;

export const POST = route(async (req, { params }) => {
  const { id, action } = await params;
  const u = await requireUser(req);
  const c = await db.query.campaigns.findFirst({ where: eq(C.id, id) });
  if (!c) throw notFound("Campaign not found.");
  const owner = c.advertiserId === u.id;

  // ---------- creator applies ----------
  if (action === "apply") {
    if (!u.isCreator) throw forbidden("Switch on your creator profile to apply.");
    if (owner) throw bad("You can't apply to your own campaign.");
    if (!c.openToCreators || !["ACTIVE", "PENDING_REVIEW"].includes(c.status)) throw bad("This campaign isn't accepting creators.");
    const d = await body(req, z.object({ pitch: z.string().trim().max(500).default("") }));
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.applications).where(and(eq(schema.applications.campaignId, id), eq(schema.applications.status, "APPROVED")));
    if (n >= c.maxCreators) throw bad("This campaign has all the creators it needs.");
    const [a] = await db.insert(schema.applications).values({ campaignId: id, creatorId: u.id, pitch: d.pitch }).onConflictDoNothing().returning();
    if (!a) throw bad("You've already applied.");
    return ok({ application: a }, 201);
  }

  if (!owner) throw forbidden();

  // ---------- business verifies a claimed deal at the counter ----------
  if (action === "redeem") {
    await rateLimit(`redeem:${u.id}`, 60, 60);
    const d = await body(req, z.object({ code: z.string().trim().toUpperCase().min(6).max(12) }));
    const s = await getSettings();
    const claim = await db.query.claims.findFirst({ where: and(eq(schema.claims.code, d.code), eq(schema.claims.campaignId, id)) });
    if (!claim) throw bad("That code isn't valid for this campaign.");
    if (claim.status === "REDEEMED") throw bad("This code was already redeemed.");
    const viewer = (await db.query.users.findFirst({ where: eq(schema.users.id, claim.userId) }))!;
    let reward = 0;
    await db.transaction(async (tx) => {
      const fresh = (await tx.query.campaigns.findFirst({ where: eq(C.id, id) }))!;
      const fee = Math.round((fresh.rewardPerRedeem * s.rewardFeePct) / 100);
      const pw = await platformWallet(tx);
      if (fresh.rewardPerRedeem > 0 && fresh.rewardBudget - fresh.rewardSpent >= fresh.rewardPerRedeem + fee) {
        reward = fresh.rewardPerRedeem;
        const vw = await ensureWallet(claim.userId, tx);
        await addPending(tx, vw.id, reward, "VIEWER_REWARD", `Cashback: ${fresh.title}`, new Date(Date.now() + s.earningHoldDays * 864e5), { type: "claim", id: claim.id });
        if (fee) await post(tx, pw.id, fee, "PLATFORM_FEE", `Reward pool fee: ${fresh.title}`, { type: "campaign", id });
        await tx.update(C).set({ rewardSpent: sql`${C.rewardSpent} + ${reward + fee}`, feesCharged: sql`${C.feesCharged} + ${fee}` }).where(eq(C.id, id));
      }
      await tx.update(schema.claims).set({ status: "REDEEMED", redeemedAt: new Date(), rewardPaid: reward }).where(eq(schema.claims.id, claim.id));
      await tx.insert(schema.events).values({ type: "REDEEM", postId: claim.postId, campaignId: id, userId: claim.userId, ...fingerprint(req) });
      await tx.update(schema.posts).set({ redeemCount: sql`${schema.posts.redeemCount} + 1` }).where(eq(schema.posts.id, claim.postId));
      // Referral reward on the referred person's first real redemption (a genuine action, not a sign-up).
      if (viewer.referredById) {
        const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.claims).where(and(eq(schema.claims.userId, viewer.id), eq(schema.claims.status, "REDEEMED")));
        if (n === 1 && pw.balance >= s.referralRewardPaise) {
          const rw = await ensureWallet(viewer.referredById, tx);
          await post(tx, pw.id, -s.referralRewardPaise, "REFERRAL_REWARD", `Referral reward paid: ${viewer.handle}`, { type: "user", id: viewer.id });
          await addPending(tx, rw.id, s.referralRewardPaise, "REFERRAL_REWARD", `Your friend @${viewer.handle} redeemed their first deal`, new Date(Date.now() + s.earningHoldDays * 864e5), { type: "user", id: viewer.id });
        }
      }
    });
    return ok({ ok: true, customer: viewer.name.split(" ")[0], reward });
  }

  if (action === "submit") {
    if (c.status !== "DRAFT") throw bad("Already submitted.");
    const total = c.mediaBudget + c.creatorBudget + c.rewardBudget;
    const days = Math.max(1, Math.round((c.endAt.getTime() - c.createdAt.getTime()) / 864e5));
    await db.transaction(async (tx) => {
      const w = await ensureWallet(u.id, tx);
      if (w.balance < total) throw bad(`Add ₹${((total - w.balance) / 100).toLocaleString("en-IN")} to your wallet to launch this campaign.`);
      await post(tx, w.id, -total, "CAMPAIGN_HOLD", `Budget reserved: ${c.title}`, { type: "campaign", id });
      await tx.update(C).set({ status: "PENDING_REVIEW", startAt: new Date(), endAt: new Date(Date.now() + days * 864e5) }).where(eq(C.id, id));
    });
    await audit(u.id, "campaign.submitted", id);
    return ok({ ok: true });
  }
  if (action === "pause" || action === "resume") {
    if (action === "pause" && c.status !== "ACTIVE") throw bad("Only active campaigns can be paused.");
    if (action === "resume" && c.status !== "PAUSED") throw bad("Only paused campaigns can be resumed.");
    await db.update(C).set({ status: action === "pause" ? "PAUSED" : "ACTIVE" }).where(eq(C.id, id));
    return ok({ ok: true });
  }
  if (action === "end") {
    if (c.status === "DRAFT") { await db.delete(C).where(eq(C.id, id)); return ok({ ok: true, deleted: true }); }
    if (!["ACTIVE", "PAUSED", "PENDING_REVIEW"].includes(c.status)) throw bad("This campaign has already finished.");
    if (c.status === "PENDING_REVIEW") {
      await db.transaction(async (tx) => {
        const w = await ensureWallet(u.id, tx);
        await post(tx, w.id, c.mediaBudget + c.creatorBudget + c.rewardBudget, "CAMPAIGN_REFUND", `Campaign withdrawn: ${c.title}`, { type: "campaign", id });
        await tx.update(C).set({ status: "COMPLETED", settledAt: new Date() }).where(eq(C.id, id));
      });
    } else {
      await db.update(C).set({ status: "COMPLETED", endAt: new Date() }).where(eq(C.id, id));
      await settleCampaign(id);
    }
    await audit(u.id, "campaign.ended", id);
    return ok({ ok: true });
  }
  throw notFound();
});
