// Adiverse feed engine.
//
// Fairness rules (from the product brief):
//  • Follower count is never read here. A zero-follower creator enters the same candidate pool as anyone else.
//  • Every new post gets a guaranteed test audience (exploration boost) before performance decides further reach.
//  • Ranking uses relevance, genuine engagement, watch completion, shares, saves, conversions, quality and distance.
//  • Frequency caps and a per-author cap stop any one account or advertiser dominating a feed.
//  • Sponsored posts must satisfy the advertiser's own targeting; viewers' Verse choice can never widen it.
import { and, eq, gte, inArray, sql, desc, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSettings } from "./config";
import { distanceKm, VERSE_ORDER, verseRank, type VerseT } from "./geo";

export type Viewer = {
  id?: string; lat?: number | null; lng?: number | null; city?: string | null; state?: string | null;
  country?: string | null; localRadiusKm?: number; interests?: string[]; language?: string; birthYear?: number | null;
  verseStates?: string[]; personalizedAds?: boolean;
};
export type Tab = "foryou" | "trending" | "offers" | "startups" | "products" | "services" | "discover";

const TAB_CATEGORIES: Partial<Record<Tab, string[]>> = {
  startups: ["startup", "tech"],
  products: ["fashion", "beauty", "tech", "home", "food"],
  services: ["services", "education", "health", "fitness", "auto", "finance", "travel", "events"],
};

type Campaign = typeof schema.campaigns.$inferSelect;
type Post = typeof schema.posts.$inferSelect;

export function effectiveScope(c: Campaign): VerseT {
  const i = Math.min(verseRank(c.scope) + (c.allowExpansion ? c.expansionStage : 0), verseRank(c.maxScope));
  return VERSE_ORDER[Math.max(i, verseRank(c.scope))];
}

/** Does this campaign's targeting include the viewer? Returns a reason string when it does. */
export function campaignTargets(c: Campaign, v: Viewer): string | null {
  const scope = effectiveScope(c);
  const hasLoc = v.lat != null && v.lng != null;
  const dist = hasLoc && c.centerLat != null && c.centerLng != null ? distanceKm(v.lat!, v.lng!, c.centerLat, c.centerLng) : Infinity;
  const inRadius = dist <= c.radiusKm;
  const inCity = !!v.city && c.cities.some((x) => x.toLowerCase() === v.city!.toLowerCase());
  const inState = !!v.state && c.states.some((x) => x.toLowerCase() === v.state!.toLowerCase());
  const country = v.country ?? "IN";
  let reason: string | null = null;
  if (inRadius) reason = `You're within ${c.radiusKm} km of this business`;
  else if (scope === "LOCAL") return null;
  else if (inCity) reason = `Targeted to ${v.city}`;
  else if (scope === "CITY") return null;
  else if (inState) reason = `Targeted to ${v.state}`;
  else if (scope === "STATE") return null;
  else if (scope === "INDIA" && country === "IN") reason = "Targeted across India";
  else if (scope === "GLOBAL" && (c.countries.length === 0 || c.countries.includes("ALL") || c.countries.includes(country)))
    reason = "Targeted globally";
  if (!reason) return null;
  if (c.ageMin != null || c.ageMax != null) {
    if (v.birthYear) {
      const age = new Date().getFullYear() - v.birthYear;
      if ((c.ageMin != null && age < c.ageMin) || (c.ageMax != null && age > c.ageMax)) return null;
    }
  }
  if (c.languages.length && v.language && !c.languages.includes(v.language)) return null;
  return reason;
}

/** Viewer's Verse filter on where content comes from. */
function inVerse(p: Post, c: Campaign | null, v: Viewer, verse: VerseT) {
  const lat = c?.centerLat ?? p.lat, lng = c?.centerLng ?? p.lng;
  const city = p.city, state = p.state, country = p.country;
  switch (verse) {
    case "LOCAL": {
      if (v.lat == null || v.lng == null || lat == null || lng == null) return false;
      return distanceKm(v.lat, v.lng, lat, lng) <= (v.localRadiusKm ?? 10);
    }
    case "CITY": return !!v.city && city?.toLowerCase() === v.city.toLowerCase();
    case "STATE": {
      const wanted = v.verseStates?.length ? v.verseStates : v.state ? [v.state] : [];
      return !!state && wanted.some((s) => s.toLowerCase() === state.toLowerCase());
    }
    case "INDIA": return country === "IN";
    case "GLOBAL": return true;
  }
}

export async function buildFeed(v: Viewer, opts: { verse: VerseT; tab: Tab; exclude: string[]; limit?: number }) {
  const s = await getSettings();
  const limit = Math.min(opts.limit ?? 8, 20);
  const since = new Date(Date.now() - 1000 * 60 * 60 * 24 * 120);
  const now = new Date();

  const conds = [eq(schema.posts.status, "PUBLISHED"), gte(schema.posts.createdAt, since)];
  const cats = TAB_CATEGORIES[opts.tab];
  if (cats) conds.push(inArray(schema.posts.category, cats));
  if (opts.tab === "offers") conds.push(eq(schema.posts.isSponsored, true));
  if (opts.verse === "INDIA") conds.push(eq(schema.posts.country, "IN"));
  // Sponsored rows must belong to a live, funded campaign.
  conds.push(or(eq(schema.posts.isSponsored, false), and(
    eq(schema.campaigns.status, "ACTIVE"), sql`${schema.campaigns.startAt} <= ${now}`, sql`${schema.campaigns.endAt} > ${now}`,
    sql`${schema.campaigns.mediaSpent} < ${schema.campaigns.mediaBudget}`,
  ))!);

  const rowsP = db.select({ p: schema.posts, c: schema.campaigns, a: { id: schema.users.id, name: schema.users.name, handle: schema.users.handle, avatarUrl: schema.users.avatarUrl, isAdvertiser: schema.users.isAdvertiser }, b: { name: schema.businesses.name, verified: schema.businesses.verified } })
    .from(schema.posts)
    .leftJoin(schema.campaigns, eq(schema.posts.campaignId, schema.campaigns.id))
    .innerJoin(schema.users, eq(schema.posts.authorId, schema.users.id))
    .leftJoin(schema.businesses, eq(schema.businesses.userId, schema.campaigns.advertiserId))
    .where(and(...conds, eq(schema.users.status, "ACTIVE")))
    .orderBy(desc(schema.posts.createdAt))
    .limit(600);

  // Per-viewer state (fetched in parallel with the candidates): what they've seen today and what they've liked (for category affinity).
  const seen = new Map<string, number>();
  const affinity = new Map<string, number>();
  const dayAgo = new Date(Date.now() - 864e5);
  const [rows, imp, liked] = await Promise.all([
    rowsP,
    v.id ? db.select({ postId: schema.events.postId, n: sql<number>`count(*)::int` }).from(schema.events)
      .where(and(eq(schema.events.userId, v.id), eq(schema.events.type, "IMPRESSION"), gte(schema.events.createdAt, dayAgo)))
      .groupBy(schema.events.postId) : Promise.resolve([]),
    v.id && v.personalizedAds !== false ? db.select({ cat: schema.posts.category, n: sql<number>`count(*)::int` }).from(schema.likes)
      .innerJoin(schema.posts, eq(schema.likes.postId, schema.posts.id)).where(eq(schema.likes.userId, v.id)).groupBy(schema.posts.category) : Promise.resolve([]),
  ]);
  imp.forEach((r) => seen.set(r.postId, r.n));
  const totalLikes = liked.reduce((a, r) => a + r.n, 0) || 1;
  liked.forEach((r) => affinity.set(r.cat, r.n / totalLikes));
  const interests = new Set((v.personalizedAds === false ? [] : v.interests ?? []).map((x) => x.toLowerCase()));
  const exclude = new Set(opts.exclude);

  const scored: { row: (typeof rows)[number]; score: number; reasons: string[] }[] = [];
  for (const row of rows) {
    const { p, c } = row;
    if (exclude.has(p.id) || p.authorId === v.id) continue;
    const reasons: string[] = [];
    if (p.isSponsored) {
      if (!c) continue;
      const t = campaignTargets(c, v);
      if (!t) continue;
      reasons.push(t);
      if ((seen.get(p.id) ?? 0) >= s.frequencyCapPerDay) continue;
    }
    if (!inVerse(p, c, v, opts.verse)) continue;

    // --- quality from genuine engagement (Bayesian-smoothed so new posts aren't punished) ---
    const weighted = p.likeCount + 2 * p.saveCount + 3 * p.shareCount + 3 * p.clickCount + 5 * p.claimCount + 8 * p.redeemCount;
    const er = (weighted + 0.05 * 50) / (p.impressions + 50);
    const completion = p.views ? p.completions / p.views : 0.4;
    const quality = Math.min(er / 0.1, 2) * 0.6 + completion * 0.4 + p.qualityScore * 0.2;

    // --- relevance to this viewer ---
    const tags = [p.category, ...p.hashtags].map((x) => x.toLowerCase());
    const interestHit = tags.some((t) => interests.has(t));
    let relevance = 1 + (interestHit ? 0.6 : 0) + (affinity.get(p.category) ?? 0);
    if (interestHit) reasons.push(`Matches your interest in ${p.category}`);
    if (c && c.interests.length && c.interests.some((x) => interests.has(x.toLowerCase()))) relevance += 0.3;

    // --- distance, freshness, exploration ---
    const lat = c?.centerLat ?? p.lat, lng = c?.centerLng ?? p.lng;
    let locality = 1;
    if (v.lat != null && v.lng != null && lat != null && lng != null) {
      const d = distanceKm(v.lat, v.lng, lat, lng);
      locality = opts.verse === "LOCAL" ? 1 / (1 + d / 4) + 0.3 : 1 / (1 + d / 400) + 0.6;
      if (d < 15) reasons.push(`${d < 1 ? "Under 1" : Math.round(d)} km from you`);
    }
    const ageH = (Date.now() - p.createdAt.getTime()) / 36e5;
    const freshness = opts.tab === "trending" ? Math.exp(-ageH / 48) : Math.exp(-ageH / 240) + 0.15;
    const exploring = p.impressions < s.testAudienceImpressions;
    const exploration = exploring ? (opts.tab === "discover" ? 3 : 1.6) : opts.tab === "discover" ? 0.2 : 1;
    if (exploring) reasons.push("New post getting its fair test audience");

    // --- pacing & repeat views ---
    let pacing = 1;
    if (c && c.mediaBudget > 0) {
      const spentRatio = c.mediaSpent / c.mediaBudget;
      const timeRatio = Math.min(1, Math.max(0.02, (Date.now() - c.startAt.getTime()) / (c.endAt.getTime() - c.startAt.getTime())));
      if (spentRatio > timeRatio * 1.3) pacing = 0.45; // spending too fast for its schedule
    }
    const repeat = seen.has(p.id) ? 0.25 : 1;
    const trendBoost = opts.tab === "trending" ? 1 + Math.log1p(weighted) : 1;
    const jitter = 0.85 + Math.random() * 0.3; // rotation so equal posts share exposure

    const score = quality * relevance * locality * freshness * exploration * pacing * repeat * trendBoost * jitter;
    scored.push({ row, score, reasons });
  }
  scored.sort((a, b) => b.score - a.score);

  // Diversity: cap posts per author (and per campaign) on each page.
  const out: typeof scored = [];
  const perAuthor = new Map<string, number>(), perCampaign = new Map<string, number>();
  for (const x of scored) {
    const a = x.row.p.authorId, cid = x.row.p.campaignId ?? "";
    if ((perAuthor.get(a) ?? 0) >= s.maxPerAuthorPerPage) continue;
    if (cid && (perCampaign.get(cid) ?? 0) >= s.maxPerAuthorPerPage) continue;
    perAuthor.set(a, (perAuthor.get(a) ?? 0) + 1);
    if (cid) perCampaign.set(cid, (perCampaign.get(cid) ?? 0) + 1);
    out.push(x);
    if (out.length >= limit) break;
  }
  return { items: out, candidates: scored.length };
}

export async function decorateForViewer(items: Awaited<ReturnType<typeof buildFeed>>["items"], viewerId?: string) {
  const ids = items.map((x) => x.row.p.id);
  const liked = new Set<string>(), saved = new Set<string>(), claimed = new Map<string, string>();
  if (viewerId && ids.length) {
    const cids = items.map((x) => x.row.p.campaignId).filter(Boolean) as string[];
    const [l, sv, cl] = await Promise.all([
      db.select({ id: schema.likes.postId }).from(schema.likes).where(and(eq(schema.likes.userId, viewerId), inArray(schema.likes.postId, ids))),
      db.select({ id: schema.saves.postId }).from(schema.saves).where(and(eq(schema.saves.userId, viewerId), inArray(schema.saves.postId, ids))),
      cids.length ? db.select().from(schema.claims).where(and(eq(schema.claims.userId, viewerId), inArray(schema.claims.campaignId, cids))) : Promise.resolve([]),
    ]);
    l.forEach((r) => liked.add(r.id)); sv.forEach((r) => saved.add(r.id)); cl.forEach((r) => claimed.set(r.campaignId, r.code));
  }
  return items.map(({ row: { p, c, a, b }, reasons }) => ({
    id: p.id, type: p.type, caption: p.caption, hashtags: p.hashtags, category: p.category, mediaUrls: p.mediaUrls,
    thumbnailUrl: p.thumbnailUrl, durationSec: p.durationSec, city: p.city, state: p.state, createdAt: p.createdAt,
    isSponsored: p.isSponsored,
    stats: { likes: p.likeCount, comments: p.commentCount, shares: p.shareCount, saves: p.saveCount },
    author: a, business: b?.name ? b : null,
    campaign: c && p.isSponsored ? {
      id: c.id, title: c.title, offerTitle: c.offerTitle, offerDetails: c.offerDetails, ctaType: c.ctaType, ctaUrl: c.ctaUrl,
      whatsapp: c.whatsapp, rewardPerRedeem: c.rewardBudget - c.rewardSpent >= c.rewardPerRedeem ? c.rewardPerRedeem : 0,
      claimedCode: claimed.get(c.id) ?? null, endAt: c.endAt,
    } : null,
    liked: liked.has(p.id), saved: saved.has(p.id), why: reasons.slice(0, 3),
  }));
}
