import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok, body, notFound, forbidden } from "@/lib/http";
import { requireUser } from "@/lib/auth";

export const POST = route(async (req, { params }) => {
  const { id } = await params;
  const u = await requireUser(req);
  const a = await db.query.applications.findFirst({ where: eq(schema.applications.id, id) });
  if (!a) throw notFound();
  const c = await db.query.campaigns.findFirst({ where: eq(schema.campaigns.id, a.campaignId) });
  if (c?.advertiserId !== u.id) throw forbidden();
  const d = await body(req, z.object({ approve: z.boolean() }));
  await db.update(schema.applications).set({ status: d.approve ? "APPROVED" : "REJECTED" }).where(eq(schema.applications.id, id));
  return ok({ ok: true });
});
