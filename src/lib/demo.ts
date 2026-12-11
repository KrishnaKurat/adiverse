// Sample content for showing the app before real businesses join. Every sample account is named
// "(sample)", every image carries a SAMPLE badge, and the accounts can't be logged into.
// Admins load or remove it from Admin → Overview.
import { eq, like } from "drizzle-orm";
import { db, schema } from "@/db";
import { randomCode } from "./http";
import { ensureWallet, post } from "./wallet";

const INDORE = { lat: 22.7244, lng: 75.8839 };
const EMAIL = (k: string) => `sample-${k}@adiverse.invalid`;

async function sampleUser(key: string, name: string, extra: Partial<typeof schema.users.$inferInsert> = {}) {
  const [u] = await db.insert(schema.users).values({
    email: EMAIL(key), passwordHash: "!", name, handle: `sample_${key}`, referralCode: randomCode(8),
    city: "Indore", state: "Madhya Pradesh", ...INDORE, bio: "Sample account used to demonstrate Adiverse.", ...extra,
  }).onConflictDoNothing().returning();
  return u ?? (await db.query.users.findFirst({ where: eq(schema.users.email, EMAIL(key)) }))!;
}

export async function loadDemo() {
  const days = (n: number) => new Date(Date.now() + n * 864e5);
  const biz = [
    { key: "cafe", name: "Chai Corner (sample)", cat: "cafe", img: "/demo/cafe.jpg",
      c: { title: "Free cookie week", objective: "FOOT_TRAFFIC" as const, offerTitle: "Free cookie with any chai", offerDetails: "Sample offer for demonstration.", ctaType: "CLAIM_DEAL" as const, scope: "LOCAL" as const, maxScope: "STATE" as const, allowExpansion: true, radiusKm: 15, centerLat: INDORE.lat, centerLng: INDORE.lng, cities: ["Indore"], states: ["Madhya Pradesh"], rewardBudget: 150000, rewardPerRedeem: 2500, openToCreators: true, creatorBudget: 200000, creatorRate: 6000, brief: "Show the kulhad chai and the cookie. Real reactions, no scripts." },
      caption: "Kulhad chai and a warm cookie, on us ☕ #indore #chai" },
    { key: "gym", name: "IronFit Gym (sample)", cat: "fitness", img: "/demo/gym.jpg",
      c: { title: "Trial week", objective: "FOOT_TRAFFIC" as const, offerTitle: "First week free, no joining fee", offerDetails: "Sample offer for demonstration.", ctaType: "CLAIM_DEAL" as const, scope: "CITY" as const, maxScope: "CITY" as const, radiusKm: 10, centerLat: 22.7533, centerLng: 75.8937, cities: ["Indore"], states: [] },
      caption: "Your first week is on us 💪 #indore #fitness" },
    { key: "sneakers", name: "Stride Sneakers (sample)", cat: "fashion", img: "/demo/sneakers.jpg",
      c: { title: "Winter drop", objective: "CONVERSIONS" as const, offerTitle: "Runner, 20% off this week", ctaType: "SHOP" as const, ctaUrl: "https://example.com", scope: "INDIA" as const, maxScope: "INDIA" as const, radiusKm: 5, cities: [], states: [] },
      caption: "Built for monsoon streets and winter mornings. #sneakers" },
  ];
  for (const b of biz) {
    const u = await sampleUser(b.key, b.name, { isAdvertiser: true });
    if (await db.query.campaigns.findFirst({ where: eq(schema.campaigns.advertiserId, u.id) })) continue;
    await db.insert(schema.businesses).values({ userId: u.id, name: b.name, category: b.cat, city: "Indore", state: "Madhya Pradesh", ...INDORE, address: "Sample address" }).onConflictDoNothing();
    const media = 400000;
    const total = media + (b.c.creatorBudget ?? 0) + (b.c.rewardBudget ?? 0);
    await db.transaction(async (tx) => {
      const w = await ensureWallet(u.id, tx);
      await post(tx, w.id, total, "ADJUSTMENT", "Sample credit (not real money)");
      const [c] = await tx.insert(schema.campaigns).values({ advertiserId: u.id, category: b.cat, mediaBudget: media, status: "ACTIVE", startAt: new Date(), endAt: days(30), ...b.c }).returning();
      await post(tx, w.id, -total, "CAMPAIGN_HOLD", `Budget reserved: ${c.title}`, { type: "campaign", id: c.id });
      await tx.insert(schema.posts).values({ authorId: u.id, campaignId: c.id, isSponsored: true, type: "IMAGE", category: b.cat, caption: b.caption, hashtags: (b.caption.match(/#\w+/g) ?? []).map((h) => h.slice(1)),
        mediaUrls: [b.img], thumbnailUrl: b.img, status: "PUBLISHED", lat: c.centerLat, lng: c.centerLng, city: "Indore", state: "Madhya Pradesh" });
    });
  }
  const cr = await sampleUser("creator", "Neha (sample creator)", { isCreator: true });
  const has = await db.query.posts.findFirst({ where: eq(schema.posts.authorId, cr.id) });
  if (!has) await db.insert(schema.posts).values([
    { authorId: cr.id, type: "IMAGE", category: "food", caption: "Best late-night poha in Indore? #indore #food", hashtags: ["indore", "food"], mediaUrls: ["/demo/food.jpg"], thumbnailUrl: "/demo/food.jpg", status: "PUBLISHED", ...INDORE, city: "Indore", state: "Madhya Pradesh" },
    { authorId: cr.id, type: "IMAGE", category: "travel", caption: "Rajwada evenings 🌇 #indore", hashtags: ["indore"], mediaUrls: ["/demo/travel.jpg"], thumbnailUrl: "/demo/travel.jpg", status: "PUBLISHED", ...INDORE, city: "Indore", state: "Madhya Pradesh" },
  ]);
  return { ok: true };
}

export async function removeDemo() {
  const rows = await db.select({ id: schema.users.id }).from(schema.users).where(like(schema.users.email, "sample-%@adiverse.invalid"));
  for (const r of rows) await db.delete(schema.users).where(eq(schema.users.id, r.id));
  return { removed: rows.length };
}
