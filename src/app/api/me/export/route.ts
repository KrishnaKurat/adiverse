import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { route } from "@/lib/http";
import { requireUser, publicUser } from "@/lib/auth";

/** DPDP-style data export: everything we hold about the signed-in user, as JSON. */
export const GET = route(async (req) => {
  const u = await requireUser(req);
  const w = await db.query.wallets.findFirst({ where: eq(schema.wallets.userId, u.id) });
  const data = {
    exportedAt: new Date().toISOString(),
    profile: publicUser(u),
    business: await db.query.businesses.findFirst({ where: eq(schema.businesses.userId, u.id) }),
    posts: await db.select().from(schema.posts).where(eq(schema.posts.authorId, u.id)),
    comments: await db.select().from(schema.comments).where(eq(schema.comments.userId, u.id)),
    likes: await db.select().from(schema.likes).where(eq(schema.likes.userId, u.id)),
    saves: await db.select().from(schema.saves).where(eq(schema.saves.userId, u.id)),
    claims: await db.select().from(schema.claims).where(eq(schema.claims.userId, u.id)),
    campaigns: await db.select().from(schema.campaigns).where(eq(schema.campaigns.advertiserId, u.id)),
    submissions: await db.select().from(schema.submissions).where(eq(schema.submissions.creatorId, u.id)),
    wallet: w, ledger: w ? await db.select().from(schema.ledger).where(eq(schema.ledger.walletId, w.id)) : [],
    payments: await db.select().from(schema.payments).where(eq(schema.payments.userId, u.id)),
    withdrawals: await db.select().from(schema.withdrawals).where(eq(schema.withdrawals.userId, u.id)),
  };
  return new Response(JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? Number(v) : v), 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="adiverse-data-${u.handle}.json"` },
  });
});
