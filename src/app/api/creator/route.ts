import { desc, eq, sql, and } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { ensureWallet } from "@/lib/wallet";

export const GET = route(async (req) => {
  const u = await requireUser(req);
  const w = await ensureWallet(u.id);
  const applications = await db.select({ a: schema.applications, campaign: { id: schema.campaigns.id, title: schema.campaigns.title, creatorModel: schema.campaigns.creatorModel, creatorRate: schema.campaigns.creatorRate, status: schema.campaigns.status, endAt: schema.campaigns.endAt } })
    .from(schema.applications).innerJoin(schema.campaigns, eq(schema.campaigns.id, schema.applications.campaignId))
    .where(eq(schema.applications.creatorId, u.id)).orderBy(desc(schema.applications.createdAt));
  const submissions = await db.select({ s: schema.submissions, post: { id: schema.posts.id, thumbnailUrl: schema.posts.thumbnailUrl, status: schema.posts.status, views: schema.posts.views, impressions: schema.posts.impressions, clicks: schema.posts.clickCount, redeems: schema.posts.redeemCount }, campaign: { title: schema.campaigns.title, creatorModel: schema.campaigns.creatorModel } })
    .from(schema.submissions).innerJoin(schema.posts, eq(schema.posts.id, schema.submissions.postId)).innerJoin(schema.campaigns, eq(schema.campaigns.id, schema.submissions.campaignId))
    .where(eq(schema.submissions.creatorId, u.id)).orderBy(desc(schema.submissions.createdAt));
  const [totals] = await db.select({
    lifetime: sql<number>`coalesce(sum(${schema.ledger.amount}) filter (where ${schema.ledger.type} = 'CREATOR_EARNING'), 0)::int`,
  }).from(schema.ledger).where(eq(schema.ledger.walletId, w.id));
  const pending = await db.select().from(schema.pendingEarnings).where(and(eq(schema.pendingEarnings.walletId, w.id), eq(schema.pendingEarnings.released, false), eq(schema.pendingEarnings.voided, false))).orderBy(schema.pendingEarnings.releaseAt);
  const [posts] = await db.select({ n: sql<number>`count(*)::int`, views: sql<number>`coalesce(sum(${schema.posts.views}),0)::int` }).from(schema.posts).where(and(eq(schema.posts.authorId, u.id), eq(schema.posts.status, "PUBLISHED")));
  return ok({ wallet: { balance: w.balance, pending: w.pending }, lifetimeReleased: totals.lifetime, pending, applications, submissions, posts });
});
