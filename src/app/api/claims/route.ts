import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth";

export const GET = route(async (req) => {
  const u = await requireUser(req);
  const rows = await db.select({ c: schema.claims, campaign: { title: schema.campaigns.title, offerTitle: schema.campaigns.offerTitle, offerDetails: schema.campaigns.offerDetails, endAt: schema.campaigns.endAt, rewardPerRedeem: schema.campaigns.rewardPerRedeem }, business: { name: schema.businesses.name, address: schema.businesses.address, city: schema.businesses.city, whatsapp: schema.businesses.whatsapp } })
    .from(schema.claims).innerJoin(schema.campaigns, eq(schema.campaigns.id, schema.claims.campaignId))
    .leftJoin(schema.businesses, eq(schema.businesses.userId, schema.campaigns.advertiserId))
    .where(eq(schema.claims.userId, u.id)).orderBy(desc(schema.claims.createdAt));
  return ok({ claims: rows });
});
