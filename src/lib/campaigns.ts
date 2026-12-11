import { z } from "zod";
import { and, eq, gte, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { campaignTargets } from "./feed";
import { getSettings, CATEGORIES, INDIAN_STATES } from "./config";
import { reverseCity } from "./geo";

const rupees = z.number().min(0).max(10_000_000);
export const CampaignInput = z.object({
  title: z.string().trim().min(3).max(80),
  objective: z.enum(["AWARENESS", "TRAFFIC", "FOOT_TRAFFIC", "CONVERSIONS"]),
  category: z.enum(CATEGORIES as [string, ...string[]]),
  offerTitle: z.string().trim().max(80).default(""),
  offerDetails: z.string().trim().max(500).default(""),
  ctaType: z.enum(["CLAIM_DEAL", "SHOP", "WEBSITE", "WHATSAPP"]),
  ctaUrl: z.string().url().optional().or(z.literal("")),
  whatsapp: z.string().regex(/^\+?\d{10,13}$/, "enter a valid WhatsApp number").optional().or(z.literal("")),
  scope: z.enum(["LOCAL", "CITY", "STATE", "INDIA", "GLOBAL"]),
  maxScope: z.enum(["LOCAL", "CITY", "STATE", "INDIA", "GLOBAL"]).optional(),
  allowExpansion: z.boolean().default(false),
  centerLat: z.number().min(-90).max(90).optional(),
  centerLng: z.number().min(-180).max(180).optional(),
  radiusKm: z.number().min(0.5).max(100).default(5),
  cities: z.array(z.string().max(60)).max(30).default([]),
  states: z.array(z.enum(INDIAN_STATES as [string, ...string[]])).max(36).default([]),
  countries: z.array(z.string().max(3)).max(50).default(["IN"]),
  ageMin: z.number().int().min(13).max(100).optional(),
  ageMax: z.number().int().min(13).max(100).optional(),
  interests: z.array(z.string().max(30)).max(10).default([]),
  languages: z.array(z.string().max(5)).max(10).default([]),
  mediaBudget: rupees, creatorBudget: rupees.default(0), rewardBudget: rupees.default(0),
  dailyCap: rupees.optional(),
  openToCreators: z.boolean().default(false),
  brief: z.string().max(2000).default(""),
  creatorModel: z.enum(["FIXED", "CPM", "CPC", "CPA"]).default("CPM"),
  creatorRate: rupees.default(0),
  maxCreators: z.number().int().min(1).max(500).default(20),
  rewardPerRedeem: rupees.default(0),
  days: z.number().int().min(1).max(90),
});
export type CampaignInputT = z.infer<typeof CampaignInput>;

const p = (r: number | undefined) => (r == null ? undefined : Math.round(r * 100));

export function toRow(d: CampaignInputT, advertiserId: string) {
  const home = d.centerLat != null && d.centerLng != null ? reverseCity(d.centerLat, d.centerLng) : null;
  const cities = d.cities.length ? d.cities : home && d.scope !== "LOCAL" ? [home.name] : [];
  const states = d.states.length ? d.states : home && ["STATE"].includes(d.scope) ? [home.state] : [];
  return {
    advertiserId, title: d.title, objective: d.objective, category: d.category, offerTitle: d.offerTitle, offerDetails: d.offerDetails,
    ctaType: d.ctaType, ctaUrl: d.ctaUrl || null, whatsapp: d.whatsapp || null,
    scope: d.scope, maxScope: d.allowExpansion ? (d.maxScope ?? d.scope) : d.scope, allowExpansion: d.allowExpansion,
    centerLat: d.centerLat ?? null, centerLng: d.centerLng ?? null, radiusKm: d.radiusKm, cities, states,
    countries: d.scope === "GLOBAL" && (!d.countries.length || d.countries.includes("ALL")) ? ["ALL"] : d.countries,
    ageMin: d.ageMin ?? null, ageMax: d.ageMax ?? null, interests: d.interests, languages: d.languages,
    mediaBudget: p(d.mediaBudget)!, creatorBudget: p(d.creatorBudget)!, rewardBudget: p(d.rewardBudget)!, dailyCap: p(d.dailyCap) ?? null,
    openToCreators: d.openToCreators && d.creatorBudget > 0, brief: d.brief, creatorModel: d.creatorModel, creatorRate: p(d.creatorRate)!,
    maxCreators: d.maxCreators, rewardPerRedeem: p(d.rewardPerRedeem)!,
    startAt: new Date(), endAt: new Date(Date.now() + d.days * 864e5),
  };
}

export function validateRow(r: ReturnType<typeof toRow>, minBudget: number) {
  const total = r.mediaBudget + r.creatorBudget + r.rewardBudget;
  if (total < minBudget) return `Minimum total budget is ₹${minBudget / 100}.`;
  if (r.mediaBudget <= 0) return "Add a media budget so your ad can be shown.";
  if (r.scope === "LOCAL" && (r.centerLat == null || r.centerLng == null)) return "Pick your location on the map for a LocalVerse campaign.";
  if (r.scope === "CITY" && !r.cities.length) return "Choose at least one city.";
  if (r.scope === "STATE" && !r.states.length) return "Choose at least one state.";
  if (r.ctaType === "WHATSAPP" && !r.whatsapp) return "Add a WhatsApp number for the WhatsApp button.";
  if ((r.ctaType === "SHOP" || r.ctaType === "WEBSITE") && !r.ctaUrl) return "Add the link for your button.";
  if (r.ctaType === "CLAIM_DEAL" && !r.offerTitle) return "Describe the deal people will claim.";
  if (r.openToCreators && r.creatorRate <= 0) return "Set how much creators earn.";
  if (r.rewardBudget > 0 && r.rewardPerRedeem <= 0) return "Set the cashback per redeemed deal.";
  if (r.ageMin != null && r.ageMax != null && r.ageMin > r.ageMax) return "Minimum age must be below maximum age.";
  return null;
}

/** Realistic, inventory-based estimate. Never promises reach — returns ranges and says what limits them. */
export async function estimate(r: ReturnType<typeof toRow> & { cpm: number }) {
  const s = await getSettings();
  const days = Math.max(1, Math.round((r.endAt.getTime() - r.startAt.getTime()) / 864e5));
  const active = await db.select({
    id: schema.users.id, lat: schema.users.lat, lng: schema.users.lng, city: schema.users.city, state: schema.users.state,
    country: schema.users.country, language: schema.users.language, birthYear: schema.users.birthYear,
  }).from(schema.users).where(and(eq(schema.users.status, "ACTIVE"), gte(schema.users.lastActiveAt, new Date(Date.now() - 30 * 864e5)), ne(schema.users.id, r.advertiserId)));
  const fake = { ...r, id: "est", status: "ACTIVE", expansionStage: 0 } as unknown as typeof schema.campaigns.$inferSelect;
  const audience = active.filter((u) => campaignTargets(fake, u)).length;

  // Historical performance on the platform (falls back to conservative defaults when data is thin).
  const [h] = await db.select({
    imp: sql<number>`coalesce(sum(${schema.posts.impressions}),0)::int`, clk: sql<number>`coalesce(sum(${schema.posts.clickCount} + ${schema.posts.claimCount}),0)::int`,
  }).from(schema.posts).where(eq(schema.posts.isSponsored, true));
  const histCtr = h.imp > 2000 ? h.clk / h.imp : null;
  const ctrLow = histCtr ? histCtr * 0.7 : 0.006, ctrHigh = histCtr ? histCtr * 1.3 : 0.018;

  const budgetImps = Math.floor((r.mediaBudget / r.cpm) * 1000);
  const inventoryImps = Math.floor(audience * days * s.frequencyCapPerDay * 0.35);
  const imps = Math.min(budgetImps, inventoryImps);
  const limitedBy = inventoryImps < budgetImps ? "audience" : "budget";
  const reach = Math.min(audience, Math.round(imps / 1.8));
  const range = (n: number) => ({ low: Math.round(n * 0.6), high: Math.round(n * 1.0) });
  return {
    days, cpm: r.cpm, audienceNow: audience,
    impressions: range(imps), reach: range(reach),
    clicks: { low: Math.round(imps * 0.6 * ctrLow), high: Math.round(imps * ctrHigh) },
    limitedBy, basedOnHistory: !!histCtr,
    note: limitedBy === "audience"
      ? `Your targeting currently covers about ${audience.toLocaleString("en-IN")} active people. Widen the area or allow expansion to use the full budget — any unspent budget is refunded.`
      : "Estimates are ranges, not guarantees. Actual results depend on how people respond to your ad.",
  };
}
