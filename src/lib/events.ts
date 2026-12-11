// Engagement tracking with anti-fraud checks. Invalid events are still stored (for auditing)
// but never count toward billing, ranking, creator payouts or rewards.
import { and, eq, gte, sql, countDistinct } from "drizzle-orm";
import { db, schema } from "@/db";
import { notFound } from "./http";

type EType = (typeof schema.eventType.enumValues)[number];
const E = schema.events, P = schema.posts, C = schema.campaigns;

const DEDUPE_MIN: Partial<Record<EType, number>> = { IMPRESSION: 30, VIEW: 30, COMPLETE: 60 * 24, CLICK: 60 * 24, SHARE: 60 * 24 };
const COUNTER: Partial<Record<EType, keyof typeof P.$inferSelect>> = {
  IMPRESSION: "impressions", VIEW: "views", COMPLETE: "completions", CLICK: "clickCount", SHARE: "shareCount",
};

export async function alert(kind: string, details: Record<string, unknown>, ids: { userId?: string | null; campaignId?: string | null; postId?: string | null }, severity = 1) {
  // One open alert per kind/target per hour is enough.
  const hourAgo = new Date(Date.now() - 36e5);
  const dup = await db.query.fraudAlerts.findFirst({
    where: and(eq(schema.fraudAlerts.kind, kind), eq(schema.fraudAlerts.status, "OPEN"), gte(schema.fraudAlerts.createdAt, hourAgo),
      ids.userId ? eq(schema.fraudAlerts.userId, ids.userId) : ids.campaignId ? eq(schema.fraudAlerts.campaignId, ids.campaignId) : sql`true`),
  });
  if (!dup) await db.insert(schema.fraudAlerts).values({ kind, details, severity, userId: ids.userId ?? null, campaignId: ids.campaignId ?? null, postId: ids.postId ?? null });
}

export async function recordEvent(input: { type: EType; postId: string; userId?: string | null; deviceHash: string; ipHash: string; watchMs?: number; accountCreatedAt?: Date }) {
  const post = await db.query.posts.findFirst({ where: eq(P.id, input.postId) });
  if (!post || post.status !== "PUBLISHED") throw notFound("Post not available.");
  const campaign = post.campaignId ? await db.query.campaigns.findFirst({ where: eq(C.id, post.campaignId) }) : null;
  const who = input.userId ? eq(E.userId, input.userId) : eq(E.deviceHash, input.deviceHash);
  let valid = true, reason: string | null = null;

  // 1. Self-engagement never counts.
  if (input.userId && (input.userId === post.authorId || input.userId === campaign?.advertiserId)) { valid = false; reason = "self_engagement"; }

  // 2. Duplicate within the dedupe window.
  const win = DEDUPE_MIN[input.type];
  if (valid && win) {
    const since = new Date(Date.now() - win * 60_000);
    const [d] = await db.select({ n: sql<number>`count(*)::int` }).from(E)
      .where(and(eq(E.postId, post.id), eq(E.type, input.type), eq(E.valid, true), gte(E.createdAt, since), who));
    if (d.n > 0) { valid = false; reason = "duplicate"; }
  }

  // 3. A "view" needs real watch time.
  if (valid && input.type === "VIEW" && (input.watchMs ?? 0) < 2000) { valid = false; reason = "too_short"; }
  if (valid && input.type === "COMPLETE" && post.durationSec && (input.watchMs ?? 0) < post.durationSec * 1000 * 0.85) { valid = false; reason = "incomplete"; }

  // 4. Bursts from a single device (bots scroll and tap far faster than people).
  if (valid) {
    const [b] = await db.select({ n: sql<number>`count(*)::int` }).from(E)
      .where(and(eq(E.deviceHash, input.deviceHash), gte(E.createdAt, new Date(Date.now() - 10 * 60_000))));
    if (b.n > 150) {
      valid = false; reason = "device_burst";
      await alert("device_burst", { deviceHash: input.deviceHash, eventsIn10Min: b.n }, { userId: input.userId, postId: post.id }, 2);
    }
  }

  // 5. Many accounts clicking the same campaign from one network = click farm.
  if (valid && campaign && (input.type === "CLICK" || input.type === "CLAIM")) {
    const [r] = await db.select({ n: countDistinct(E.userId) }).from(E)
      .where(and(eq(E.ipHash, input.ipHash), eq(E.campaignId, campaign.id), gte(E.createdAt, new Date(Date.now() - 36e5))));
    if (r.n >= 15) {
      valid = false; reason = "ip_cluster";
      await alert("ip_cluster", { ipHash: input.ipHash, distinctAccounts: r.n }, { campaignId: campaign.id }, 3);
    }
  }

  // 6. Brand-new accounts clicking ads are counted but watched.
  if (valid && campaign && input.type === "CLICK" && input.accountCreatedAt && Date.now() - input.accountCreatedAt.getTime() < 5 * 60_000) {
    await alert("new_account_click", { minutesOld: Math.round((Date.now() - input.accountCreatedAt.getTime()) / 60000) }, { userId: input.userId, campaignId: campaign.id }, 1);
  }

  // 7. Paid impressions stop once the campaign's daily cap is reached.
  let billable = valid && input.type === "IMPRESSION" && post.isSponsored && !!campaign && campaign.status === "ACTIVE";
  if (billable && campaign!.dailyCap) {
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    const [t] = await db.select({ n: sql<number>`count(*)::int` }).from(E)
      .where(and(eq(E.campaignId, campaign!.id), eq(E.type, "IMPRESSION"), eq(E.valid, true), gte(E.createdAt, dayStart)));
    if ((t.n * campaign!.cpm) / 1000 >= campaign!.dailyCap) billable = false;
  }

  await db.insert(E).values({
    type: input.type, postId: post.id, campaignId: campaign?.id ?? null, userId: input.userId ?? null,
    deviceHash: input.deviceHash, ipHash: input.ipHash, watchMs: Math.max(0, Math.min(input.watchMs ?? 0, 36e5)), valid, fraudReason: reason,
  });

  if (valid) {
    const col = COUNTER[input.type];
    const patch: Record<string, unknown> = {};
    if (col) patch[col] = sql`${P[col as "impressions"]} + 1`;
    if (input.type === "VIEW" || input.type === "COMPLETE") patch.watchMsTotal = sql`${P.watchMsTotal} + ${Math.round(input.watchMs ?? 0)}`;
    if (Object.keys(patch).length) await db.update(P).set(patch).where(eq(P.id, post.id));
    if (billable) await db.update(C).set({ mediaSpent: sql`least(${C.mediaSpent} + ${campaign!.cpm / 1000}, ${C.mediaBudget})` }).where(eq(C.id, campaign!.id));
  }
  return { valid, reason };
}
