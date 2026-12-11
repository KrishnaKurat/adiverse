import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok, notFound, forbidden } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { effectiveScope } from "@/lib/feed";
import { settleCampaign } from "@/lib/settle";

export const GET = route(async (req, { params }) => {
  const { id } = await params;
  const u = await requireUser(req);
  let c = await db.query.campaigns.findFirst({ where: eq(schema.campaigns.id, id) });
  if (!c) throw notFound("Campaign not found.");
  const owner = c.advertiserId === u.id, admin = u.adminRole !== "NONE";

  // Creators can see the brief of open campaigns.
  if (!owner && !admin) {
    if (!c.openToCreators) throw forbidden();
    const business = await db.query.businesses.findFirst({ where: eq(schema.businesses.userId, c.advertiserId) });
    const app = await db.query.applications.findFirst({ where: and(eq(schema.applications.campaignId, id), eq(schema.applications.creatorId, u.id)) });
    const mine = await db.select({ s: schema.submissions, thumb: schema.posts.thumbnailUrl, status: schema.posts.status, views: schema.posts.views })
      .from(schema.submissions).innerJoin(schema.posts, eq(schema.posts.id, schema.submissions.postId))
      .where(and(eq(schema.submissions.campaignId, id), eq(schema.submissions.creatorId, u.id)));
    return ok({
      view: "creator",
      campaign: { id: c.id, title: c.title, category: c.category, brief: c.brief, offerTitle: c.offerTitle, offerDetails: c.offerDetails, creatorModel: c.creatorModel, creatorRate: c.creatorRate, creatorBudgetLeft: c.creatorBudget - c.creatorSpent, scope: c.scope, cities: c.cities, states: c.states, endAt: c.endAt, status: c.status },
      business, application: app ?? null, submissions: mine,
    });
  }

  if (owner && c.status !== "DRAFT") { await settleCampaign(c.id).catch(() => {}); c = (await db.query.campaigns.findFirst({ where: eq(schema.campaigns.id, id) }))!; }
  const posts = await db.select({ p: schema.posts, author: { name: schema.users.name, handle: schema.users.handle } }).from(schema.posts)
    .innerJoin(schema.users, eq(schema.users.id, schema.posts.authorId)).where(eq(schema.posts.campaignId, id)).orderBy(desc(schema.posts.createdAt));
  const applications = await db.select({ a: schema.applications, creator: { name: schema.users.name, handle: schema.users.handle, city: schema.users.city } })
    .from(schema.applications).innerJoin(schema.users, eq(schema.users.id, schema.applications.creatorId)).where(eq(schema.applications.campaignId, id)).orderBy(desc(schema.applications.createdAt));
  const submissions = await db.select().from(schema.submissions).where(eq(schema.submissions.campaignId, id));
  const daily = await db.execute(sql`
    select to_char(date_trunc('day', created_at), 'YYYY-MM-DD') d,
      count(*) filter (where type='IMPRESSION' and valid)::int impressions,
      count(*) filter (where type='VIEW' and valid)::int views,
      count(*) filter (where type='CLICK' and valid)::int clicks,
      count(*) filter (where type='CLAIM')::int claims,
      count(*) filter (where type='REDEEM')::int redeems,
      count(*) filter (where not valid)::int blocked
    from events where campaign_id = ${id} group by 1 order by 1`);
  const [reach] = await db.select({ n: sql<number>`count(distinct coalesce(${schema.events.userId}, ${schema.events.deviceHash}))::int` }).from(schema.events)
    .where(and(eq(schema.events.campaignId, id), eq(schema.events.type, "IMPRESSION"), eq(schema.events.valid, true)));
  const [blocked] = await db.select({ n: sql<number>`coalesce(sum(n),0)::int`, reasons: sql<Record<string, number>>`coalesce(jsonb_object_agg(r, n), '{}'::jsonb)` })
    .from(sql`(select fraud_reason r, count(*)::int n from events where campaign_id = ${id} and not valid group by 1) x`);
  const totals = posts.reduce((a, { p }) => ({
    impressions: a.impressions + p.impressions, views: a.views + p.views, clicks: a.clicks + p.clickCount, claims: a.claims + p.claimCount,
    redeems: a.redeems + p.redeemCount, likes: a.likes + p.likeCount, shares: a.shares + p.shareCount, saves: a.saves + p.saveCount,
  }), { impressions: 0, views: 0, clicks: 0, claims: 0, redeems: 0, likes: 0, shares: 0, saves: 0 });
  return ok({
    view: "owner", campaign: { ...c, effectiveScope: effectiveScope(c) },
    posts: posts.map(({ p, author }) => ({ ...p, watchMsTotal: Number(p.watchMsTotal), author, submission: submissions.find((s) => s.postId === p.id) ?? null })),
    applications, totals: { ...totals, uniqueReach: reach.n, blockedEvents: blocked.n, blockedReasons: blocked.reasons },
    daily: daily.rows,
    money: {
      reserved: c.mediaBudget + c.creatorBudget + c.rewardBudget,
      media: { budget: c.mediaBudget, spent: Math.ceil(c.mediaSpent) },
      creators: { budget: c.creatorBudget, spent: c.creatorSpent },
      rewards: { budget: c.rewardBudget, spent: c.rewardSpent },
      platformFees: c.feesCharged,
    },
  });
});
