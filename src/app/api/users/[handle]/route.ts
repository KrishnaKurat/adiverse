import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok, notFound, bad } from "@/lib/http";
import { getUser, requireUser } from "@/lib/auth";

export const GET = route(async (req, { params }) => {
  const { handle } = await params;
  const me = await getUser(req);
  const u = await db.query.users.findFirst({ where: eq(schema.users.handle, handle.toLowerCase()) });
  if (!u || u.status !== "ACTIVE") throw notFound("This profile doesn't exist.");
  const business = await db.query.businesses.findFirst({ where: eq(schema.businesses.userId, u.id) });
  const posts = await db.select({ id: schema.posts.id, type: schema.posts.type, thumbnailUrl: schema.posts.thumbnailUrl, views: schema.posts.views, isSponsored: schema.posts.isSponsored, caption: schema.posts.caption })
    .from(schema.posts).where(and(eq(schema.posts.authorId, u.id), eq(schema.posts.status, "PUBLISHED"))).orderBy(desc(schema.posts.createdAt)).limit(60);
  const [{ n: followers }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.follows).where(eq(schema.follows.followingId, u.id));
  const [{ n: following }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.follows).where(eq(schema.follows.followerId, u.id));
  const [{ n: campaignsDone }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.submissions).where(and(eq(schema.submissions.creatorId, u.id), eq(schema.submissions.status, "APPROVED")));
  const isFollowing = me ? !!(await db.query.follows.findFirst({ where: and(eq(schema.follows.followerId, me.id), eq(schema.follows.followingId, u.id)) })) : false;
  return ok({
    profile: { id: u.id, name: u.name, handle: u.handle, bio: u.bio, avatarUrl: u.avatarUrl, city: u.city, isCreator: u.isCreator, isAdvertiser: u.isAdvertiser, createdAt: u.createdAt },
    business: business ? { name: business.name, category: business.category, website: business.website, whatsapp: business.whatsapp, verified: business.verified, city: business.city } : null,
    posts, followers, following, campaignsDone, isFollowing, isMe: me?.id === u.id,
  });
});

// Following is a social feature only — it never changes who sees an ad.
export const POST = route(async (req, { params }) => {
  const { handle } = await params;
  const me = await requireUser(req);
  const u = await db.query.users.findFirst({ where: eq(schema.users.handle, handle.toLowerCase()) });
  if (!u) throw notFound();
  if (u.id === me.id) throw bad("You can't follow yourself.");
  const f = and(eq(schema.follows.followerId, me.id), eq(schema.follows.followingId, u.id));
  if (await db.query.follows.findFirst({ where: f })) { await db.delete(schema.follows).where(f); return ok({ following: false }); }
  await db.insert(schema.follows).values({ followerId: me.id, followingId: u.id });
  return ok({ following: true });
});
