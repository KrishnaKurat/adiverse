import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok, body } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { planFromText, captions } from "@/lib/ai";
import { CampaignInput, toRow, estimate } from "@/lib/campaigns";
import { getSettings } from "@/lib/config";
import { rateLimit } from "@/lib/redis";

export const POST = route(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`ai:${u.id}`, 30, 3600);
  const d = await body(req, z.object({ prompt: z.string().trim().min(10, "describe your business, budget and area").max(600) }));
  const biz = await db.query.businesses.findFirst({ where: eq(schema.businesses.userId, u.id) });
  const { plan, reasoning } = planFromText(d.prompt, { lat: biz?.lat ?? u.lat, lng: biz?.lng ?? u.lng, city: biz?.city ?? u.city, state: biz?.state ?? u.state });
  const parsed = CampaignInput.parse({ ...plan, title: plan.title });
  const s = await getSettings();
  const est = await estimate({ ...toRow(parsed, u.id), cpm: s.defaultCpm });
  const copy = await captions({ business: biz?.name ?? u.name, category: plan.category, offer: plan.offerTitle, city: plan.cities[0] ?? biz?.city ?? u.city });
  return ok({ plan, reasoning, estimate: est, creative: copy });
});
