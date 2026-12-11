import { and, desc, eq, gt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok } from "@/lib/http";
import { getUser } from "@/lib/auth";

// Open creator campaigns. No follower minimum — anyone with a creator profile can apply.
export const GET = route(async (req) => {
  const u = await getUser(req);
  const C = schema.campaigns;
  const rows = await db.select({
    id: C.id, title: C.title, category: C.category, brief: C.brief, offerTitle: C.offerTitle, creatorModel: C.creatorModel, creatorRate: C.creatorRate,
    budgetLeft: sql<number>`${C.creatorBudget} - ${C.creatorSpent}`, scope: C.scope, cities: C.cities, states: C.states, endAt: C.endAt, maxCreators: C.maxCreators,
    business: schema.businesses.name, verified: schema.businesses.verified,
    approved: sql<number>`(select count(*)::int from creator_applications a where a.campaign_id = ${C.id} and a.status = 'APPROVED')`,
    myStatus: u ? sql<string | null>`(select status::text from creator_applications a where a.campaign_id = ${C.id} and a.creator_id = ${u.id})` : sql<null>`null`,
  }).from(C).leftJoin(schema.businesses, eq(schema.businesses.userId, C.advertiserId))
    .where(and(eq(C.openToCreators, true), eq(C.status, "ACTIVE"), gt(C.endAt, new Date()), sql`${C.creatorBudget} > ${C.creatorSpent}`))
    .orderBy(desc(C.createdAt)).limit(50);
  return ok({ campaigns: rows });
});
