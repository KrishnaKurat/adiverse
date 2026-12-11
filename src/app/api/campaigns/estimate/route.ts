import { route, ok, body } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { CampaignInput, toRow, estimate } from "@/lib/campaigns";
import { getSettings } from "@/lib/config";

export const POST = route(async (req) => {
  const u = await requireUser(req);
  const d = await body(req, CampaignInput.extend({ title: CampaignInput.shape.title.default("Estimate"), objective: CampaignInput.shape.objective.default("AWARENESS"), category: CampaignInput.shape.category.default("general"), ctaType: CampaignInput.shape.ctaType.default("WEBSITE") }));
  const s = await getSettings();
  return ok({ estimate: await estimate({ ...toRow(d, u.id), cpm: s.defaultCpm }) });
});
