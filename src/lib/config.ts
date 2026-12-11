// Platform economics and rules. Admins can override any of these in the Settings table.
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

export const DEFAULT_SETTINGS = {
  // Fees the platform takes. Media budget is platform revenue (Adiverse is the publisher).
  creatorFeePct: 15, // taken from creator pool payouts
  rewardFeePct: 10, // taken from viewer reward pool
  gstPct: 18, // GST charged on top of wallet top-ups (advertising services)
  tdsPct: 0, // set after CA review of applicable sections
  minWithdrawal: 10000, // ₹100
  earningHoldDays: 7, // creator earnings wait this long for fraud review before becoming withdrawable
  defaultCpm: 4000, // ₹40 per 1,000 valid impressions
  testAudienceImpressions: 200, // each new ad gets this many test impressions before the ranker judges it
  expansionEngagementThreshold: 0.06, // engagement rate needed to expand to the next radius
  frequencyCapPerDay: 2, // max times one person sees the same ad per day
  maxPerAuthorPerPage: 2, // stops a few accounts dominating a feed page
  referralRewardPaise: 2500, // ₹25 when a referred user's first claim is redeemed
  minCampaignBudget: 50000, // ₹500
};
export type Settings = typeof DEFAULT_SETTINGS;

let cache: { at: number; v: Settings } | null = null;
export async function getSettings(): Promise<Settings> {
  if (cache && Date.now() - cache.at < 30_000) return cache.v;
  const rows = await db.select().from(schema.settings);
  const v = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const r of rows) if (r.key in v) v[r.key] = r.value;
  cache = { at: Date.now(), v: v as Settings };
  return cache.v;
}
export async function setSetting(key: keyof Settings, value: number) {
  await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
  cache = null;
}
export function clearSettingsCache() { cache = null; }
export const _eq = eq;

export const CATEGORIES = [
  "food", "cafe", "fashion", "beauty", "fitness", "tech", "education", "services",
  "home", "travel", "events", "health", "auto", "finance", "startup", "general",
];
export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
  "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
  "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi", "Jammu and Kashmir", "Ladakh",
  "Puducherry", "Chandigarh",
];
// Small built-in gazetteer so location works without a paid geocoding key.
export const CITIES: { name: string; state: string; lat: number; lng: number }[] = [
  { name: "Indore", state: "Madhya Pradesh", lat: 22.7196, lng: 75.8577 },
  { name: "Bhopal", state: "Madhya Pradesh", lat: 23.2599, lng: 77.4126 },
  { name: "Ujjain", state: "Madhya Pradesh", lat: 23.1765, lng: 75.7885 },
  { name: "Mumbai", state: "Maharashtra", lat: 19.076, lng: 72.8777 },
  { name: "Pune", state: "Maharashtra", lat: 18.5204, lng: 73.8567 },
  { name: "Nagpur", state: "Maharashtra", lat: 21.1458, lng: 79.0882 },
  { name: "Delhi", state: "Delhi", lat: 28.6139, lng: 77.209 },
  { name: "Bengaluru", state: "Karnataka", lat: 12.9716, lng: 77.5946 },
  { name: "Hyderabad", state: "Telangana", lat: 17.385, lng: 78.4867 },
  { name: "Chennai", state: "Tamil Nadu", lat: 13.0827, lng: 80.2707 },
  { name: "Kolkata", state: "West Bengal", lat: 22.5726, lng: 88.3639 },
  { name: "Ahmedabad", state: "Gujarat", lat: 23.0225, lng: 72.5714 },
  { name: "Surat", state: "Gujarat", lat: 21.1702, lng: 72.8311 },
  { name: "Jaipur", state: "Rajasthan", lat: 26.9124, lng: 75.7873 },
  { name: "Lucknow", state: "Uttar Pradesh", lat: 26.8467, lng: 80.9462 },
  { name: "Kanpur", state: "Uttar Pradesh", lat: 26.4499, lng: 80.3319 },
  { name: "Patna", state: "Bihar", lat: 25.5941, lng: 85.1376 },
  { name: "Chandigarh", state: "Chandigarh", lat: 30.7333, lng: 76.7794 },
  { name: "Kochi", state: "Kerala", lat: 9.9312, lng: 76.2673 },
  { name: "Guwahati", state: "Assam", lat: 26.1445, lng: 91.7362 },
  { name: "Bhubaneswar", state: "Odisha", lat: 20.2961, lng: 85.8245 },
  { name: "Dehradun", state: "Uttarakhand", lat: 30.3165, lng: 78.0322 },
  { name: "Goa", state: "Goa", lat: 15.4909, lng: 73.8278 },
  { name: "Leh", state: "Ladakh", lat: 34.1526, lng: 77.5771 },
  { name: "Srinagar", state: "Jammu and Kashmir", lat: 34.0837, lng: 74.7973 },
  { name: "Visakhapatnam", state: "Andhra Pradesh", lat: 17.6868, lng: 83.2185 },
  { name: "Coimbatore", state: "Tamil Nadu", lat: 11.0168, lng: 76.9558 },
  { name: "Raipur", state: "Chhattisgarh", lat: 21.2514, lng: 81.6296 },
  { name: "Ranchi", state: "Jharkhand", lat: 23.3441, lng: 85.3096 },
  { name: "Amritsar", state: "Punjab", lat: 31.634, lng: 74.8723 },
];
