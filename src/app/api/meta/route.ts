import { route, ok } from "@/lib/http";
import { CATEGORIES, CITIES, INDIAN_STATES, getSettings } from "@/lib/config";

export const GET = route(async () => {
  const s = await getSettings();
  return ok({
    categories: CATEGORIES, states: INDIAN_STATES, cities: CITIES.map((c) => ({ name: c.name, state: c.state, lat: c.lat, lng: c.lng })),
    economics: { creatorFeePct: s.creatorFeePct, rewardFeePct: s.rewardFeePct, cpm: s.defaultCpm, minCampaignBudget: s.minCampaignBudget, gstPct: s.gstPct, holdDays: s.earningHoldDays },
  });
});
