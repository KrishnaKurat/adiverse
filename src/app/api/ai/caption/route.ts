import { z } from "zod";
import { route, ok, body } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { captions } from "@/lib/ai";
import { rateLimit } from "@/lib/redis";

export const POST = route(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`ai:${u.id}`, 30, 3600);
  const d = await body(req, z.object({ category: z.string().max(30), offer: z.string().max(120).default(""), business: z.string().max(80).optional() }));
  return ok(await captions({ business: d.business ?? u.name, category: d.category, offer: d.offer, city: u.city }));
});
