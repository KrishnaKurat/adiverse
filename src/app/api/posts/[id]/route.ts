import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok, notFound, forbidden } from "@/lib/http";
import { getUser, requireUser } from "@/lib/auth";
import { decorateForViewer } from "@/lib/feed";

export const GET = route(async (req, { params }) => {
  const { id } = await params;
  const u = await getUser(req);
  const [row] = await db.select({ p: schema.posts, c: schema.campaigns, a: { id: schema.users.id, name: schema.users.name, handle: schema.users.handle, avatarUrl: schema.users.avatarUrl, isAdvertiser: schema.users.isAdvertiser }, b: { name: schema.businesses.name, verified: schema.businesses.verified } })
    .from(schema.posts).leftJoin(schema.campaigns, eq(schema.posts.campaignId, schema.campaigns.id))
    .innerJoin(schema.users, eq(schema.posts.authorId, schema.users.id))
    .leftJoin(schema.businesses, eq(schema.businesses.userId, schema.campaigns.advertiserId))
    .where(eq(schema.posts.id, id));
  if (!row) throw notFound("This post isn't available.");
  const visible = row.p.status === "PUBLISHED" || row.p.authorId === u?.id || row.c?.advertiserId === u?.id || (u && u.adminRole !== "NONE");
  if (!visible) throw notFound("This post isn't available.");
  const [item] = await decorateForViewer([{ row, score: 0, reasons: [] }], u?.id);
  return ok({ post: { ...item, status: row.p.status } });
});

export const DELETE = route(async (req, { params }) => {
  const { id } = await params;
  const u = await requireUser(req);
  const p = await db.query.posts.findFirst({ where: eq(schema.posts.id, id) });
  if (!p) throw notFound();
  if (p.authorId !== u.id && u.adminRole === "NONE") throw forbidden();
  await db.update(schema.posts).set({ status: "REMOVED" }).where(eq(schema.posts.id, id));
  return ok({ ok: true });
});
