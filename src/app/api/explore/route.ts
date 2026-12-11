import { and, desc, eq, ilike, or, sql, gte } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok } from "@/lib/http";

export const GET = route(async (req) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  const like = `%${q.replace(/[%_]/g, "")}%`;
  const P = schema.posts;
  const postWhere = q
    ? and(eq(P.status, "PUBLISHED"), or(ilike(P.caption, like), ilike(P.category, like), ilike(P.city, like), sql`${q.toLowerCase().replace(/^#/, "")} = any(${P.hashtags})`))
    : and(eq(P.status, "PUBLISHED"), gte(P.createdAt, new Date(Date.now() - 14 * 864e5)));
  const posts = await db.select({ id: P.id, type: P.type, thumbnailUrl: P.thumbnailUrl, caption: P.caption, isSponsored: P.isSponsored, views: P.views, city: P.city })
    .from(P).where(postWhere)
    .orderBy(q ? desc(P.createdAt) : desc(sql`(${P.likeCount} + 2*${P.shareCount} + 2*${P.saveCount} + 3*${P.claimCount})::float / (${P.impressions} + 20)`))
    .limit(30);
  const people = q ? await db.select({ name: schema.users.name, handle: schema.users.handle, avatarUrl: schema.users.avatarUrl, isCreator: schema.users.isCreator, isAdvertiser: schema.users.isAdvertiser, city: schema.users.city })
    .from(schema.users).where(and(eq(schema.users.status, "ACTIVE"), or(ilike(schema.users.name, like), ilike(schema.users.handle, like)))).limit(10) : [];
  const tags = await db.execute(sql`select tag, count(*)::int n from (select unnest(hashtags) tag from posts where status='PUBLISHED' and created_at > now() - interval '14 days') t group by tag order by n desc limit 12`);
  const now = new Date();
  const campaigns = await db.select({ id: schema.campaigns.id, title: schema.campaigns.title, offerTitle: schema.campaigns.offerTitle, category: schema.campaigns.category, scope: schema.campaigns.scope, city: sql<string>`${schema.campaigns.cities}[1]`, business: schema.businesses.name })
    .from(schema.campaigns).leftJoin(schema.businesses, eq(schema.businesses.userId, schema.campaigns.advertiserId))
    .where(and(eq(schema.campaigns.status, "ACTIVE"), gte(schema.campaigns.endAt, now), q ? or(ilike(schema.campaigns.title, like), ilike(schema.campaigns.offerTitle, like), ilike(schema.campaigns.category, like)) : sql`true`))
    .orderBy(desc(schema.campaigns.createdAt)).limit(10);
  return ok({ posts, people, tags: tags.rows, campaigns });
});
