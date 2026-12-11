// AI campaign assistant. The planner is a deterministic rules engine (always works, explainable).
// If ANTHROPIC_API_KEY is set, captions and creative ideas are written by Claude; otherwise templates are used
// and the response says so (`source: "templates"`).
import { CITIES, INDIAN_STATES } from "./config";

const CATEGORY_WORDS: [string, RegExp][] = [
  ["cafe", /\b(cafe|café|coffee|tea|chai|bakery)\b/i],
  ["food", /\b(restaurant|food|dhaba|biryani|pizza|kitchen|sweets|cloud kitchen|thali)\b/i],
  ["fitness", /\b(gym|fitness|yoga|crossfit|zumba)\b/i],
  ["beauty", /\b(salon|spa|beauty|parlou?r|makeup|skincare|cosmetic)\b/i],
  ["fashion", /\b(cloth|clothing|fashion|boutique|saree|apparel|shoes?|sneakers?|jewell?ery)\b/i],
  ["education", /\b(coaching|tuition|classes|academy|course|school|institute)\b/i],
  ["tech", /\b(app|saas|software|gadget|electronics|mobile shop)\b/i],
  ["startup", /\b(startup|d2c|launch(ed|ing)? (a|our) brand)\b/i],
  ["health", /\b(clinic|doctor|dental|pharmacy|hospital|physio)\b/i],
  ["home", /\b(furniture|decor|interior|home)\b/i],
  ["events", /\b(event|concert|wedding|party|exhibition)\b/i],
  ["travel", /\b(travel|hotel|homestay|tour|resort)\b/i],
  ["services", /\b(repair|cleaning|plumb|laundry|service)\b/i],
];

export function planFromText(text: string, fallbackLoc?: { lat: number | null; lng: number | null; city: string | null; state: string | null }) {
  const t = text.toLowerCase();
  const budgetM = t.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|lakh)?|([\d,]+)\s*(?:rupees|rs)\b/);
  let budget = 5000;
  if (budgetM) {
    budget = parseFloat((budgetM[1] ?? budgetM[3]).replace(/,/g, ""));
    if (budgetM[2] === "k" || budgetM[2] === "thousand") budget *= 1000;
    if (budgetM[2] === "lakh") budget *= 100000;
  }
  const kmM = t.match(/(\d+(?:\.\d+)?)\s*(?:km|kilomet)/);
  const category = CATEGORY_WORDS.find(([, re]) => re.test(text))?.[0] ?? "general";
  const cities = CITIES.filter((c) => new RegExp(`\\b${c.name.toLowerCase()}\\b`).test(t));
  const states = INDIAN_STATES.filter((s) => t.includes(s.toLowerCase()));
  const national = /(across|all over|throughout|whole|entire)\s+india|nationwide|pan[- ]india/.test(t);
  const global = /\b(global|worldwide|international)\b/.test(t);

  let scope: "LOCAL" | "CITY" | "STATE" | "INDIA" | "GLOBAL" = "LOCAL";
  if (global) scope = "GLOBAL"; else if (national) scope = "INDIA"; else if (states.length && !kmM) scope = "STATE";
  else if (cities.length > 1 && !kmM) scope = "CITY"; else if (!kmM && cities.length === 1 && !/(near|around|within)/.test(t)) scope = "CITY";
  const center = cities[0] ?? (fallbackLoc?.lat != null ? { lat: fallbackLoc.lat, lng: fallbackLoc.lng!, name: fallbackLoc.city ?? "", state: fallbackLoc.state ?? "" } : null);
  if (scope === "LOCAL" && !center) scope = "INDIA";
  const radiusKm = kmM ? Math.min(100, parseFloat(kmM[1])) : category === "cafe" || category === "food" ? 5 : 10;

  const local = scope === "LOCAL" || scope === "CITY";
  const days = budget <= 3000 ? 5 : budget <= 10000 ? 7 : budget <= 50000 ? 14 : 30;
  const useCreators = budget >= 3000;
  const useRewards = local && budget >= 2000;
  const creatorPct = useCreators ? 0.25 : 0, rewardPct = useRewards ? 0.15 : 0;
  const media = Math.round(budget * (1 - creatorPct - rewardPct));
  const creatorBudget = Math.round(budget * creatorPct), rewardBudget = Math.round(budget * rewardPct);
  const rewardPerRedeem = useRewards ? Math.max(20, Math.min(100, Math.round(rewardBudget / 40 / 10) * 10)) : 0;
  const objective = local ? "FOOT_TRAFFIC" : /sales|orders|buy|shop/.test(t) ? "CONVERSIONS" : /app|download|website|visit/.test(t) ? "TRAFFIC" : "AWARENESS";
  const placeName = cities[0]?.name ?? fallbackLoc?.city ?? "your area";

  return {
    plan: {
      title: `${category === "general" ? "Launch" : category[0].toUpperCase() + category.slice(1)} campaign in ${placeName}`.slice(0, 80),
      objective, category, scope, maxScope: scope === "LOCAL" ? "CITY" : scope === "CITY" ? "STATE" : scope,
      allowExpansion: scope === "LOCAL" || scope === "CITY",
      centerLat: center?.lat, centerLng: center?.lng, radiusKm,
      cities: scope === "CITY" ? cities.map((c) => c.name) : [], states: scope === "STATE" ? states : [],
      ctaType: local ? "CLAIM_DEAL" : objective === "TRAFFIC" ? "WEBSITE" : "SHOP",
      offerTitle: local ? (category === "cafe" ? "Free cookie with any coffee" : "10% off your first visit") : "",
      mediaBudget: media, creatorBudget, rewardBudget, rewardPerRedeem,
      openToCreators: useCreators, creatorModel: "CPM", creatorRate: 60, days,
      dailyCap: Math.round(media / days),
    },
    reasoning: [
      `Budget read as ₹${budget.toLocaleString("en-IN")} over ${days} days (about ₹${Math.round(budget / days).toLocaleString("en-IN")} a day).`,
      scope === "LOCAL" ? `LocalVerse, ${radiusKm} km around ${placeName} — the people who can actually walk in.` : `${scope[0] + scope.slice(1).toLowerCase()}Verse targeting${cities.length ? ` (${cities.map((c) => c.name).join(", ")})` : ""}.`,
      useRewards ? `${Math.round(rewardPct * 100)}% as cashback (₹${rewardPerRedeem} per redeemed deal) — you only pay when a customer actually shows up.` : "No cashback pool: better to put a small budget into reach.",
      useCreators ? `${Math.round(creatorPct * 100)}% for local creators at ₹60 per 1,000 verified views — fresh videos usually outperform a single brand ad.` : "Below ₹3,000 we skip creators and run your own ad.",
      scope === "LOCAL" || scope === "CITY" ? "Expansion on: if people engage, Adiverse widens to the next Verse automatically, never past what you allow." : "",
    ].filter(Boolean),
  };
}

const TEMPLATES: Record<string, string[]> = {
  cafe: ["☕ New in town! Your next favourite coffee is {near}. Show this ad for {offer}.", "Study spot? Date spot? Chill spot. ☕ {offer} this week only."],
  food: ["🍽️ Hungry? {offer} — just {near}. Tap to claim before it's gone.", "Real food, real close. {offer} 🔥"],
  fitness: ["💪 Your first workout's on us. {offer} {near}.", "No excuses — the gym is {near}. {offer}"],
  beauty: ["✨ Glow-up season. {offer} {near}.", "Book your look 💇 {offer}"],
  fashion: ["👟 New drop. {offer}. Limited sizes.", "Fresh fits for the weekend 🛍️ {offer}"],
  general: ["🎉 Something new is here — {offer}.", "Discover us {near}. {offer}"],
};
export async function captions(input: { business: string; category: string; offer: string; city?: string | null }) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (key) {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5", max_tokens: 500,
          messages: [{ role: "user", content: `Write 3 short, honest social video ad captions (max 150 chars each, 1 emoji max, no false claims) and 5 hashtags for: business "${input.business}", category ${input.category}, offer "${input.offer}", city ${input.city ?? "India"}. Reply as JSON: {"captions":[],"hashtags":[],"ideas":[3 short video shot ideas]}` }],
        }),
      });
      if (res.ok) {
        const j = await res.json();
        const parsed = JSON.parse(String(j.content?.[0]?.text ?? "").replace(/^```json|```$/g, ""));
        return { source: "claude" as const, ...parsed };
      }
    } catch { /* fall back to templates */ }
  }
  const near = input.city ? `right here in ${input.city}` : "near you";
  const offer = input.offer || "special launch offer";
  const list = TEMPLATES[input.category] ?? TEMPLATES.general;
  return {
    source: "templates" as const,
    captions: list.map((x) => x.replace("{near}", near).replace("{offer}", offer)),
    hashtags: [input.category, input.city?.toLowerCase(), "local", "deal", "adiverse"].filter(Boolean),
    ideas: ["Open on the product in the first second — no logo intro.", "Show a real customer reaction or the first sip/bite.", "End with the offer on screen and where to find you."],
  };
}
