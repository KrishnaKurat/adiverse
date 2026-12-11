// Sample dataset for demos and testing every feature: 10 businesses across 7 cities, 6 creators,
// 16 viewers, live / pending / paused campaigns, photo, video and carousel posts, likes, comments,
// saves, follows, deal claims and redemptions, creator applications and submissions, wallets with
// earnings in review, withdrawal requests, reports and fraud alerts.
//
// Everything is clearly sample: account names end in "(sample)", emails are @adiverse.invalid,
// the videos carry a SAMPLE badge, and money is pretend. Photos are free-licence Unsplash images.
// Sample accounts can be signed into only when DEMO_PASSWORD is set.
// Admins load or remove it in one click from Admin → Overview.
import bcrypt from "bcryptjs";
import { createId } from "@paralleldrive/cuid2";
import { eq, inArray, like, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { findCity } from "./geo";
import { randomCode } from "./http";
import { platformWallet } from "./wallet";

const EMAIL_LIKE = "sample-%@adiverse.invalid";
const photo = (id: string, w = 1080, h = 1920) => `https://images.unsplash.com/photo-${id}?w=${w}&h=${h}&fit=crop&q=75`;
const thumb = (id: string) => photo(id, 360, 640);
const P = {
  chai: ["1761483281417-778013dc0177", "1693302050215-66ae33076745", "1619581073186-5b4ae1b0caad"],
  coffee: ["1542372147193-a7aca54189cd", "1601759226606-1352c1290364"],
  street: ["1631451457509-454a498df1c0", "1621334721541-370a13974de8", "1523949538449-87dd068b65e6", "1605333409672-4f7db57ba3a2", "1728364283053-b1e2abe71611"],
  gym: ["1517836357463-d25dfeac3438", "1761839258420-5c3e2f2e2a74", "1758875569612-94d5e0f1a35f", "1689877020200-403d8542d95d"],
  sneakers: ["1595950653106-6c9ebd614d3a", "1525966222134-fcfa99b8ae77", "1600269452121-4f2416e55c28", "1759306188476-99169b6259e3"],
  saree: ["1610030469983-98e550d6193c", "1617627143750-d86bc21e42bb", "1727430228383-aa1fb59db8bf", "1710440189404-e95fabead2a3"],
  salon: ["1634449571010-02389ed0f9b0", "1580618672591-eb180b1a973f", "1605497788044-5a32c7078486", "1761839256791-6a93f89fb8b0"],
  city: ["1569758267239-d08deb78bb1a", "1592639296346-560c37a0f711", "1770310607863-2ceb47c6b18e", "1760782065835-a6a5e06509c3", "1573132223210-d65883b944aa"],
  code: ["1498050108023-c5249f4df085", "1515378960530-7c0da6231fb1", "1484788984921-03950022c9ef"],
  sweets: ["1758910536889-43ce7b3199fd", "1778448806852-db6a837fa98f", "1517244683847-7456b63c5969", "1543773495-2cd9248a5bda"],
  yoga: ["1758797315487-b3b225dff7d8", "1549951490-363c7e240302"],
};
const vid = (name: string) => ({ media: [`/demo/${name}.mp4`], thumb: `/demo/${name}.jpg`, type: "VIDEO" as const, duration: 8 });
const img = (...ids: string[]) => ({ media: ids.map((i) => photo(i)), thumb: thumb(ids[0]), type: ids.length > 1 ? ("CAROUSEL" as const) : ("IMAGE" as const), duration: null });

// Small deterministic RNG so every load looks the same.
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const between = (a: number, b: number) => Math.floor(a + rnd() * (b - a + 1));
const daysAgo = (d: number, h = between(8, 22)) => new Date(Date.now() - d * 864e5 - h * 36e5 + between(0, 3599) * 1000);

const BIZ = [
  { k: "chaicorner", name: "Chai Corner (sample)", owner: "Riya Sharma", city: "Indore", cat: "cafe", addr: "Vijay Nagar, Indore",
    c: { title: "Free cookie week", objective: "FOOT_TRAFFIC", offerTitle: "Free cookie with any kulhad chai", offerDetails: "One per person. Show your code at the counter.", ctaType: "CLAIM_DEAL", scope: "LOCAL", maxScope: "STATE", allowExpansion: true, expansionStage: 1, radiusKm: 8, mediaBudget: 400000, creatorBudget: 200000, rewardBudget: 150000, rewardPerRedeem: 2500, openToCreators: true, creatorModel: "CPM", creatorRate: 6000, brief: "Show the kulhad chai and the cookie in the first 2 seconds. Real reactions, no scripts. Mention Vijay Nagar." },
    posts: [{ m: vid("v-chai"), cap: "Kulhad chai + a warm cookie, on us this week ☕ #indore #chai" }, { m: img(P.chai[0], P.chai[1], P.chai[2]), cap: "Evening chai scenes 🫖 Swipe for the cookie. #indore #chailovers" }] },
  { k: "sarafabites", name: "Sarafa Bites (sample)", owner: "Mohit Jain", city: "Indore", cat: "food", addr: "Sarafa Bazaar, Indore",
    c: { title: "Late-night 15% off", objective: "FOOT_TRAFFIC", offerTitle: "15% off after 10 pm", offerDetails: "Valid on orders above ₹200.", ctaType: "CLAIM_DEAL", scope: "CITY", maxScope: "STATE", allowExpansion: true, radiusKm: 10, mediaBudget: 300000, rewardBudget: 80000, rewardPerRedeem: 2000 },
    posts: [{ m: img(P.street[0]), cap: "Garam bhutte, poha, jalebi. Sarafa never sleeps 🌙 #indore #streetfood" }, { m: img(P.street[2]), cap: "Our famous poha, made fresh every hour #indore #food" }] },
  { k: "ironfit", name: "IronFit Gym (sample)", owner: "Arjun Patel", city: "Indore", cat: "fitness", addr: "AB Road, Indore",
    c: { title: "Trial week", objective: "FOOT_TRAFFIC", offerTitle: "First week free, no joining fee", offerDetails: "New members only.", ctaType: "WHATSAPP", whatsapp: "+919800000001", scope: "CITY", maxScope: "CITY", radiusKm: 10, mediaBudget: 250000, creatorBudget: 150000, openToCreators: true, creatorModel: "FIXED", creatorRate: 50000, brief: "Film your first workout at IronFit. Show the equipment and the trainers." },
    posts: [{ m: vid("v-gym"), cap: "Your first week at IronFit is on us 💪 #indore #fitness" }, { m: img(P.gym[3]), cap: "New floor, new machines. Come try them free. #gym" }] },
  { k: "glowstudio", name: "Glow Studio Salon (sample)", owner: "Ananya Verma", city: "Bhopal", cat: "beauty", addr: "MP Nagar, Bhopal",
    c: { title: "Wedding season glow", objective: "FOOT_TRAFFIC", offerTitle: "₹200 off any hair spa", offerDetails: "Book on WhatsApp or walk in.", ctaType: "CLAIM_DEAL", scope: "LOCAL", maxScope: "CITY", allowExpansion: true, radiusKm: 6, mediaBudget: 200000, rewardBudget: 60000, rewardPerRedeem: 3000 },
    posts: [{ m: img(P.salon[0], P.salon[2]), cap: "Wedding season is here ✨ ₹200 off hair spa this month. #bhopal #salon" }] },
  { k: "stride", name: "Stride Sneakers (sample)", owner: "Kabir Mehta", city: "Mumbai", cat: "fashion", addr: "Bandra West, Mumbai",
    c: { title: "Winter drop", objective: "CONVERSIONS", offerTitle: "Runner 2, 20% off this week", ctaType: "SHOP", ctaUrl: "https://example.com/stride", scope: "INDIA", maxScope: "INDIA", radiusKm: 5, mediaBudget: 800000 },
    posts: [{ m: vid("v-sneaker"), cap: "Runner 2 is here. Built for monsoon streets and winter mornings. #sneakers" }, { m: img(P.sneakers[0], P.sneakers[2], P.sneakers[1]), cap: "Pick your colour 👟 Ships across India in 3 days. #sneakers #mumbai" }] },
  { k: "rangoli", name: "Rangoli Sarees (sample)", owner: "Meera Rathore", city: "Jaipur", cat: "fashion", addr: "Johari Bazaar, Jaipur",
    c: { title: "Festive collection", objective: "TRAFFIC", offerTitle: "Handblock print sarees from ₹1,499", ctaType: "WEBSITE", ctaUrl: "https://example.com/rangoli", scope: "STATE", maxScope: "INDIA", allowExpansion: true, radiusKm: 5, mediaBudget: 500000, creatorBudget: 150000, openToCreators: true, creatorModel: "CPC", creatorRate: 800, brief: "Style one of our sarees your way. Natural light, show the print up close." },
    posts: [{ m: vid("v-saree"), cap: "Festive collection, handblock printed in Jaipur 🌸 #saree #jaipur" }, { m: img(P.saree[1], P.saree[0]), cap: "Every saree is printed by hand. #handmade #rajasthan" }] },
  { k: "mithaighar", name: "Mithai Ghar (sample)", owner: "Rakesh Gupta", city: "Delhi", cat: "food", addr: "Chandni Chowk, Delhi",
    c: { title: "Shaadi season boxes", objective: "FOOT_TRAFFIC", offerTitle: "Free 250 g jalebi on boxes above ₹1,000", offerDetails: "Valid at our Chandni Chowk store.", ctaType: "CLAIM_DEAL", scope: "CITY", maxScope: "CITY", radiusKm: 10, mediaBudget: 300000, rewardBudget: 50000, rewardPerRedeem: 2000 },
    posts: [{ m: img(P.sweets[0], P.sweets[1]), cap: "Since 1968 🍬 Fresh jalebi every morning. #delhi #mithai" }] },
  { k: "codenest", name: "CodeNest Academy (sample)", owner: "Rohan Iyer", city: "Bengaluru", cat: "education", addr: "Koramangala, Bengaluru",
    c: { title: "Full-stack bootcamp", objective: "CONVERSIONS", offerTitle: "12-week bootcamp, pay after placement", ctaType: "WEBSITE", ctaUrl: "https://example.com/codenest", scope: "INDIA", maxScope: "INDIA", radiusKm: 5, mediaBudget: 600000, creatorBudget: 300000, openToCreators: true, creatorModel: "CPA", creatorRate: 15000, brief: "Talk about learning to code. Be honest about how hard it is. Link in the ad does the rest." },
    posts: [{ m: vid("v-code"), cap: "From zero to your first dev job in 12 weeks. #coding #bengaluru" }, { m: img(P.code[0]), cap: "Real projects, real mentors. #startup #tech" }] },
  { k: "beanrepublic", name: "Bean Republic (sample)", owner: "Sneha Kulkarni", city: "Pune", cat: "cafe", addr: "Koregaon Park, Pune",
    c: { title: "Weekday latte deal", objective: "FOOT_TRAFFIC", offerTitle: "Buy 1 latte, get 1 free (Mon–Thu)", ctaType: "CLAIM_DEAL", scope: "LOCAL", maxScope: "LOCAL", radiusKm: 5, mediaBudget: 150000, status: "PAUSED" },
    posts: [{ m: img(P.coffee[0]), cap: "Monday needs two lattes ☕☕ #pune #coffee" }] },
  { k: "pranayoga", name: "Prana Yoga (sample)", owner: "Kavya Nair", city: "Indore", cat: "health", addr: "Palasia, Indore",
    c: { title: "Free first class", objective: "FOOT_TRAFFIC", offerTitle: "Your first yoga class is free", ctaType: "CLAIM_DEAL", scope: "LOCAL", maxScope: "LOCAL", radiusKm: 7, mediaBudget: 120000, status: "PENDING_REVIEW" },
    posts: [{ m: img(P.yoga[0]), cap: "Sunrise batch at 6 am. First class on us 🧘 #indore #yoga" }] },
] as const;

const CREATORS = [
  { k: "neha", name: "Neha Verma", city: "Indore", bio: "Indore food and cafe reels. Started last month.", interests: ["food", "cafe"],
    posts: [{ m: vid("v-sarafa"), cap: "Sarafa at 11 pm hits different 🌙 #indore #food", cat: "food" }, { m: img(P.street[1]), cap: "Found the best bhutta stall in Indore #indore #streetfood", cat: "food" }, { m: img(P.city[2]), cap: "Rajwada evenings 🌇 #indore", cat: "travel" }] },
  { k: "arjunfit", name: "Arjun Singh", city: "Mumbai", bio: "Home workouts and honest gym reviews.", interests: ["fitness", "health"],
    posts: [{ m: img(P.gym[0]), cap: "Leg day. No excuses. #fitness #mumbai", cat: "fitness" }, { m: img(P.city[0]), cap: "Marine Drive run, 6 am 🏃 #mumbai", cat: "fitness" }] },
  { k: "priya", name: "Priya Malhotra", city: "Delhi", bio: "Ethnic wear, thrift finds, Delhi markets.", interests: ["fashion", "beauty"],
    posts: [{ m: img(P.saree[2], P.saree[3], P.saree[0]), cap: "3 ways to style one saree 🌸 Swipe → #fashion #delhi", cat: "fashion" }, { m: img(P.city[1]), cap: "Delhi winter afternoons #delhi", cat: "travel" }] },
  { k: "rohantech", name: "Rohan Das", city: "Bengaluru", bio: "Software engineer. Learning in public.", interests: ["tech", "education", "startup"],
    posts: [{ m: img(P.code[1]), cap: "Day 30 of building my startup in public #startup #bengaluru", cat: "startup" }, { m: img(P.code[2]), cap: "My desk setup for ₹40k #tech", cat: "tech" }] },
  { k: "sana", name: "Sana Qureshi", city: "Jaipur", bio: "Pink City, colours, and food.", interests: ["travel", "food", "fashion"],
    posts: [{ m: img(P.city[3]), cap: "Johari Bazaar at dusk 🌆 #jaipur", cat: "travel" }, { m: img(P.sweets[3]), cap: "Ghevar season 😍 #jaipur #food", cat: "food" }] },
  { k: "vikram", name: "Vikram Chauhan", city: "Bhopal", bio: "Lakes, food and weekend rides around Bhopal.", interests: ["travel", "auto"],
    posts: [{ m: img(P.city[4]), cap: "City of lakes from up here #bhopal", cat: "travel" }] },
];
const VIEWER_NAMES = ["Aman Gupta", "Pooja Yadav", "Rahul Mishra", "Ishita Sen", "Karan Bhatia", "Divya Pillai", "Siddharth Rao", "Nikita Joshi", "Harsh Vardhan", "Tanvi Shah", "Aditya Kumar", "Ritika Saxena", "Manish Tiwari", "Sneha Reddy", "Yash Agarwal", "Fatima Khan"];
const VIEWER_CITIES = ["Indore", "Indore", "Indore", "Indore", "Indore", "Bhopal", "Bhopal", "Mumbai", "Mumbai", "Delhi", "Delhi", "Jaipur", "Bengaluru", "Pune", "Ujjain", "Indore"];
const COMMENTS = [
  "Kal hi try kiya, ekdum mast tha 🔥", "Location kya hai exactly?", "Is the offer valid on Sunday?", "Going there after college today!",
  "Bhai ye toh next level hai 😍", "Price kitna hai?", "Mere ghar ke paas hi hai ye 😄", "Tagging my gang, chalo is weekend",
  "Redeemed it today, staff was super friendly", "Ye wala colour chahiye mujhe", "Delivery Bhopal mein hoti hai?", "Bahut sahi 👌",
  "Saw this ad and actually went. Worth it.", "Sunday ko open hai kya?", "First time seeing a useful ad lol", "Need this right now 🤤",
  "Book kaise karein?", "Mumbai mein kab aa rahe ho?", "Loved the vibe ✨", "This app shows stuff near me, finally",
];
const PLATFORM_REF = "sample";

function geo(city: string) {
  const c = findCity(city)!;
  return { city: c.name, state: c.state, lat: c.lat + (rnd() - 0.5) * 0.06, lng: c.lng + (rnd() - 0.5) * 0.06 };
}

export async function demoLoaded() {
  const r = await db.select({ id: schema.users.id }).from(schema.users).where(like(schema.users.email, EMAIL_LIKE)).limit(1);
  return r.length > 0;
}

export async function loadDemo() {
  if (await demoLoaded()) return { ok: true, already: true };
  seed = 42;
  const pw = process.env.DEMO_PASSWORD ? await bcrypt.hash(process.env.DEMO_PASSWORD, 10) : "!";
  const users: (typeof schema.users.$inferInsert)[] = [];
  const businesses: (typeof schema.businesses.$inferInsert)[] = [];
  const campaigns: (typeof schema.campaigns.$inferInsert & { id: string })[] = [];
  const posts: (typeof schema.posts.$inferInsert & { id: string })[] = [];
  const mkUser = (k: string, name: string, city: string, extra: Partial<typeof schema.users.$inferInsert> = {}) => {
    const u = { id: createId(), email: `sample-${k}@adiverse.invalid`, passwordHash: pw, name, handle: `sample_${k}`, referralCode: randomCode(8),
      ...geo(city), createdAt: daysAgo(between(10, 40)), lastActiveAt: daysAgo(between(0, 2)), birthYear: between(1985, 2005), ...extra };
    users.push(u); return u;
  };

  // ---- businesses, campaigns, creatives
  const bizUsers: Record<string, typeof users[number]> = {};
  for (const b of BIZ) {
    const u = mkUser(b.k, b.name, b.city, { isAdvertiser: true, bio: `${b.addr}. Sample business for the Adiverse demo.` });
    bizUsers[b.k] = u;
    businesses.push({ userId: u.id, name: b.name, category: b.cat, address: b.addr, city: u.city, state: u.state, lat: u.lat, lng: u.lng, verified: rnd() > 0.4, whatsapp: "+919800000000" });
    const c = b.c as Record<string, unknown>;
    const home = findCity(b.city)!;
    const id = createId();
    campaigns.push({
      id, advertiserId: u.id!, category: b.cat, status: (c.status as "ACTIVE") ?? "ACTIVE", startAt: daysAgo(7), endAt: new Date(Date.now() + between(10, 25) * 864e5),
      centerLat: u.lat, centerLng: u.lng, cities: ["CITY", "STATE"].includes(c.scope as string) || c.allowExpansion ? [home.name] : [], states: c.scope === "STATE" || c.expansionStage ? [home.state] : [],
      countries: ["IN"], creatorBudget: 0, rewardBudget: 0, rewardPerRedeem: 0, ...c,
    } as typeof campaigns[number]);
    for (const p of b.posts) posts.push({ id: createId(), authorId: u.id!, campaignId: id, isSponsored: true, type: p.m.type, category: b.cat, caption: p.cap,
      hashtags: (p.cap.match(/#\w+/g) ?? []).map((h) => h.slice(1)), mediaUrls: [...p.m.media], thumbnailUrl: p.m.thumb, durationSec: p.m.duration,
      status: "PUBLISHED", lat: u.lat, lng: u.lng, city: u.city, state: u.state, createdAt: daysAgo(between(1, 6)) });
  }
  const camp = (k: string) => campaigns.find((c) => c.advertiserId === bizUsers[k].id)!;
  const bizCity = (k: string) => BIZ.find((b) => b.k === k)!.city;

  // ---- creators and their organic posts
  const creators: Record<string, typeof users[number]> = {};
  for (const c of CREATORS) {
    const u = mkUser(c.k, `${c.name} (sample)`, c.city, { isCreator: true, bio: c.bio, interests: c.interests });
    creators[c.k] = u;
    for (const p of c.posts) posts.push({ id: createId(), authorId: u.id!, type: p.m.type, category: p.cat, caption: p.cap, hashtags: (p.cap.match(/#\w+/g) ?? []).map((h) => h.slice(1)),
      mediaUrls: [...p.m.media], thumbnailUrl: p.m.thumb, durationSec: p.m.duration, status: "PUBLISHED", lat: u.lat, lng: u.lng, city: u.city, state: u.state, createdAt: daysAgo(between(0, 9)) });
  }
  // ---- viewers
  const viewers = VIEWER_NAMES.map((n, i) => mkUser(`viewer${i + 1}`, `${n} (sample)`, VIEWER_CITIES[i], { interests: [pick(["food", "cafe", "fashion", "fitness", "tech", "beauty"]), pick(["travel", "food", "events"])] }));

  // ---- creator marketplace: applications and submissions
  const applications: (typeof schema.applications.$inferInsert)[] = [];
  const submissions: (typeof schema.submissions.$inferInsert)[] = [];
  const subPost = (creator: string, campaignKey: string, m: ReturnType<typeof img> | ReturnType<typeof vid>, cap: string, status: "APPROVED" | "PENDING", earned: number) => {
    const c = camp(campaignKey), u = creators[creator];
    const id = createId();
    posts.push({ id, authorId: u.id!, campaignId: c.id, isSponsored: true, type: m.type, category: c.category!, caption: cap, hashtags: (cap.match(/#\w+/g) ?? []).map((h) => h.slice(1)),
      mediaUrls: [...m.media], thumbnailUrl: m.thumb, durationSec: m.duration, status: status === "APPROVED" ? "PUBLISHED" : "PENDING_REVIEW", lat: c.centerLat, lng: c.centerLng, city: bizCity(campaignKey), state: findCity(bizCity(campaignKey))!.state, createdAt: daysAgo(between(1, 4)) });
    submissions.push({ campaignId: c.id, creatorId: u.id!, postId: id, status, earnedGross: earned, fixedPaid: c.creatorModel === "FIXED" && status === "APPROVED" });
  };
  applications.push(
    { campaignId: camp("chaicorner").id, creatorId: creators.neha.id!, status: "APPROVED", pitch: "I post Indore cafe reels daily." },
    { campaignId: camp("chaicorner").id, creatorId: creators.vikram.id!, status: "APPLIED", pitch: "I'm in Bhopal but visit Indore every weekend." },
    { campaignId: camp("ironfit").id, creatorId: creators.arjunfit.id!, status: "APPROVED", pitch: "Fitness creator, honest reviews only." },
    { campaignId: camp("codenest").id, creatorId: creators.rohantech.id!, status: "APPROVED", pitch: "Software engineer, I can talk about the bootcamp honestly." },
    { campaignId: camp("rangoli").id, creatorId: creators.priya.id!, status: "APPLIED", pitch: "Ethnic wear stylist, Delhi." },
    { campaignId: camp("rangoli").id, creatorId: creators.sana.id!, status: "APPROVED", pitch: "Jaipur local, I'd love to shoot at your store." },
  );
  subPost("neha", "chaicorner", img(P.chai[1]), "Tried the free cookie deal at Chai Corner 🍪 not bad at all #indore #chai", "APPROVED", 9000);
  subPost("arjunfit", "ironfit", img(P.gym[1]), "Free trial week at IronFit, here's my honest review 💪 #fitness", "APPROVED", 50000);
  subPost("sana", "rangoli", img(P.saree[3]), "Styled a Rangoli handblock saree for Teej 🌸 #jaipur #saree", "APPROVED", 4800);
  subPost("rohantech", "codenest", img(P.code[0]), "Is a coding bootcamp worth it? My honest take #coding", "PENDING", 0);

  // ---- engagement counters (organic + base for ads)
  for (const p of posts) {
    if (p.status !== "PUBLISHED") continue;
    const imp = p.isSponsored ? between(600, 2400) : between(200, 3000);
    Object.assign(p, {
      impressions: imp, views: Math.round(imp * (0.55 + rnd() * 0.3)), likeCount: Math.round(imp * (0.03 + rnd() * 0.07)),
      saveCount: Math.round(imp * (0.005 + rnd() * 0.015)), shareCount: Math.round(imp * (0.004 + rnd() * 0.012)),
      clickCount: p.isSponsored ? Math.round(imp * (0.01 + rnd() * 0.03)) : 0,
    });
    p.completions = Math.round((p.views ?? 0) * (0.3 + rnd() * 0.3));
    p.watchMsTotal = (p.views ?? 0) * between(3000, 7000);
  }

  // ---- events for campaign charts (7 days), including blocked ones
  const events: (typeof schema.events.$inferInsert)[] = [];
  const fp = () => ({ deviceHash: randomCode(16), ipHash: randomCode(16) });
  for (const p of posts) {
    if (!p.isSponsored || p.status !== "PUBLISHED") continue;
    for (let d = 6; d >= 0; d--) {
      const n = Math.round(((p.impressions ?? 0) / 7 / 20) * (0.6 + rnd() * 0.8)); // 1 row per 20 impressions keeps the table small
      for (let i = 0; i < n; i++) events.push({ type: "IMPRESSION", postId: p.id, campaignId: p.campaignId, userId: pick(viewers).id, ...fp(), createdAt: daysAgo(d), settled: true });
      for (let i = 0; i < Math.max(1, Math.round(n * 0.12)); i++) events.push({ type: "CLICK", postId: p.id, campaignId: p.campaignId, userId: pick(viewers).id, ...fp(), createdAt: daysAgo(d), settled: true });
      if (rnd() > 0.5) events.push({ type: "IMPRESSION", postId: p.id, campaignId: p.campaignId, userId: pick(viewers).id, ...fp(), createdAt: daysAgo(d), valid: false, fraudReason: pick(["duplicate", "too_short", "device_burst"]) });
    }
  }

  // ---- deal claims and redemptions
  const claims: (typeof schema.claims.$inferInsert)[] = [];
  const claimable = ["chaicorner", "sarafabites", "glowstudio", "mithaighar"];
  let redeemed = 0;
  for (const v of viewers) for (const k of claimable) {
    if (rnd() > 0.35) continue;
    const c = camp(k), post = posts.find((p) => p.campaignId === c.id && p.authorId === c.advertiserId)!;
    const isRedeemed = rnd() > 0.5;
    if (isRedeemed) redeemed++;
    claims.push({ code: randomCode(8), userId: v.id!, campaignId: c.id, postId: post.id, status: isRedeemed ? "REDEEMED" : "CLAIMED", rewardPaid: isRedeemed ? c.rewardPerRedeem! : 0, redeemedAt: isRedeemed ? daysAgo(between(0, 5)) : null, createdAt: daysAgo(between(1, 6)) });
    events.push({ type: "CLAIM", postId: post.id, campaignId: c.id, userId: v.id, ...fp(), createdAt: daysAgo(between(1, 6)), settled: true });
    if (isRedeemed) events.push({ type: "REDEEM", postId: post.id, campaignId: c.id, userId: v.id, ...fp(), createdAt: daysAgo(between(0, 5)), settled: true });
    post.claimCount = (post.claimCount ?? 0) + 1;
    if (isRedeemed) post.redeemCount = (post.redeemCount ?? 0) + 1;
  }

  // ---- campaign money, kept consistent with what was "delivered"
  for (const c of campaigns) {
    const imp = posts.filter((p) => p.campaignId === c.id).reduce((a, p) => a + (p.impressions ?? 0), 0);
    c.mediaSpent = c.status === "PENDING_REVIEW" ? 0 : Math.min(c.mediaBudget!, (imp * (c.cpm ?? 4000)) / 1000);
    const subs = submissions.filter((s) => s.campaignId === c.id);
    c.creatorSpent = subs.reduce((a, s) => a + (s.earnedGross ?? 0), 0);
    const rd = claims.filter((x) => x.campaignId === c.id && x.status === "REDEEMED").length;
    const rewardFee = Math.round((c.rewardPerRedeem ?? 0) * 0.1);
    c.rewardSpent = rd * ((c.rewardPerRedeem ?? 0) + rewardFee);
    c.feesCharged = Math.round(c.creatorSpent * 0.15) + rd * rewardFee;
  }

  // ---- social: likes, saves, comments, follows
  const likes: (typeof schema.likes.$inferInsert)[] = [], saves: (typeof schema.saves.$inferInsert)[] = [], comments: (typeof schema.comments.$inferInsert)[] = [];
  const pub = posts.filter((p) => p.status === "PUBLISHED");
  for (const v of viewers) {
    const liked = new Set<string>();
    for (let i = 0; i < between(5, 12); i++) { const p = pick(pub); if (!liked.has(p.id)) { liked.add(p.id); likes.push({ userId: v.id!, postId: p.id, createdAt: daysAgo(between(0, 5)) }); } }
    for (const id of [...liked].slice(0, between(0, 3))) saves.push({ userId: v.id!, postId: id });
  }
  for (const p of pub) {
    const n = between(0, 4);
    for (let i = 0; i < n; i++) comments.push({ postId: p.id, userId: pick(viewers).id!, text: pick(COMMENTS), createdAt: daysAgo(between(0, 4)) });
    p.commentCount = n + between(0, 20);
  }
  const follows = new Map<string, typeof schema.follows.$inferInsert>();
  const famous = [...Object.values(creators), ...Object.values(bizUsers)];
  for (const v of viewers) for (let i = 0; i < between(2, 6); i++) { const f = pick(famous); follows.set(`${v.id}:${f.id}`, { followerId: v.id!, followingId: f.id! }); }

  // ---- wallets, ledger, earnings in review, withdrawals
  const wallets: (typeof schema.wallets.$inferInsert)[] = [];
  const ledger: (typeof schema.ledger.$inferInsert)[] = [];
  const pending: (typeof schema.pendingEarnings.$inferInsert)[] = [];
  const withdrawals: (typeof schema.withdrawals.$inferInsert)[] = [];
  const mkWallet = (userId: string) => { const w = { id: createId(), userId, balance: 0, pending: 0 }; wallets.push(w); return w; };
  const entry = (w: { id: string; balance: number }, amount: number, type: (typeof schema.ledgerType.enumValues)[number], description: string, d: number, ref?: string) => {
    w.balance += amount; ledger.push({ walletId: w.id, type, amount, balanceAfter: w.balance, description, refType: ref ? "campaign" : null, refId: ref ?? null, createdAt: daysAgo(d) });
  };
  for (const b of Object.values(bizUsers)) {
    const w = mkWallet(b.id!) as { id: string; balance: number; pending: number };
    const mine = campaigns.filter((c) => c.advertiserId === b.id);
    const holds = mine.reduce((a, c) => a + c.mediaBudget! + (c.creatorBudget ?? 0) + (c.rewardBudget ?? 0), 0);
    entry(w, holds + 500000, "ADJUSTMENT", "Sample credit (not real money)", 8);
    for (const c of mine) entry(w, -(c.mediaBudget! + (c.creatorBudget ?? 0) + (c.rewardBudget ?? 0)), "CAMPAIGN_HOLD", `Budget reserved: ${c.title}`, 7, c.id);
  }
  for (const [k, u] of Object.entries(creators)) {
    const w = mkWallet(u.id!) as { id: string; balance: number; pending: number };
    const earned = submissions.filter((s) => s.creatorId === u.id).reduce((a, s) => a + (s.earnedGross ?? 0), 0);
    const net = Math.round(earned * 0.85);
    if (net > 0) {
      const released = Math.round(net * 0.6);
      entry(w, released, "CREATOR_EARNING", "Sample brand video earnings", 5);
      pending.push({ walletId: w.id, amount: net - released, type: "CREATOR_EARNING", description: "Sample brand video: last 7 days", releaseAt: new Date(Date.now() + between(2, 6) * 864e5) });
      w.pending += net - released;
    }
    if (k === "arjunfit") {
      const id = createId();
      withdrawals.push({ id, userId: u.id!, amount: 20000, netAmount: 20000, method: "UPI", upiId: "arjun.sample@okaxis", status: "REQUESTED" });
      entry(w, -20000, "WITHDRAWAL", "Withdrawal to arjun.sample@okaxis", 1);
    }
    if (k === "neha" && w.balance >= 5000) {
      withdrawals.push({ userId: u.id!, amount: 5000, netAmount: 5000, method: "BANK", accountMasked: "XXXX4321", ifsc: "HDFC0001234", holderName: "Neha Verma", status: "APPROVED" });
      entry(w, -5000, "WITHDRAWAL", "Withdrawal to bank XXXX4321", 1);
    }
  }
  for (const v of viewers) {
    const mine = claims.filter((c) => c.userId === v.id && c.status === "REDEEMED");
    const w = mkWallet(v.id!) as { id: string; balance: number; pending: number };
    for (const c of mine) { pending.push({ walletId: w.id, amount: c.rewardPaid!, type: "VIEWER_REWARD", description: "Sample cashback", releaseAt: new Date(Date.now() + between(1, 6) * 864e5) }); w.pending += c.rewardPaid!; }
  }

  // ---- moderation queue
  const someAd = posts.find((p) => p.authorId === bizUsers.stride.id)!;
  const someOrganic = posts.find((p) => p.authorId === creators.vikram.id)!;
  const reports: (typeof schema.reports.$inferInsert)[] = [
    { reporterId: viewers[2].id!, postId: someAd.id, reason: "misleading", details: "Sample report: says 20% off but the site shows full price." },
    { reporterId: viewers[7].id!, postId: someOrganic.id, reason: "spam", details: "Sample report for testing the moderation queue." },
  ];
  const alerts: (typeof schema.fraudAlerts.$inferInsert)[] = [
    { kind: "device_burst", userId: viewers[12].id, postId: someAd.id, severity: 2, details: { sample: true, eventsIn10Min: 212 } },
    { kind: "ip_cluster", campaignId: camp("sarafabites").id, severity: 3, details: { sample: true, distinctAccounts: 17 } },
  ];

  // ---- write everything in one transaction with bulk inserts
  const platformRevenue = Math.round(campaigns.reduce((a, c) => a + Math.floor(c.mediaSpent ?? 0) + (c.feesCharged ?? 0), 0));
  await db.transaction(async (tx) => {
    await tx.insert(schema.users).values(users);
    await tx.insert(schema.businesses).values(businesses);
    await tx.insert(schema.campaigns).values(campaigns);
    await tx.insert(schema.posts).values(posts);
    await tx.insert(schema.applications).values(applications);
    await tx.insert(schema.submissions).values(submissions);
    await tx.insert(schema.likes).values(likes).onConflictDoNothing();
    if (saves.length) await tx.insert(schema.saves).values(saves).onConflictDoNothing();
    if (comments.length) await tx.insert(schema.comments).values(comments);
    await tx.insert(schema.follows).values([...follows.values()]).onConflictDoNothing();
    for (let i = 0; i < events.length; i += 2000) await tx.insert(schema.events).values(events.slice(i, i + 2000));
    await tx.insert(schema.claims).values(claims);
    await tx.insert(schema.wallets).values(wallets);
    await tx.insert(schema.ledger).values(ledger);
    if (pending.length) await tx.insert(schema.pendingEarnings).values(pending);
    if (withdrawals.length) await tx.insert(schema.withdrawals).values(withdrawals);
    await tx.insert(schema.reports).values(reports);
    await tx.insert(schema.fraudAlerts).values(alerts);
    const pw2 = await platformWallet(tx);
    await tx.update(schema.wallets).set({ balance: sql`${schema.wallets.balance} + ${platformRevenue}` }).where(eq(schema.wallets.id, pw2.id));
    await tx.insert(schema.ledger).values({ walletId: pw2.id, type: "MEDIA_REVENUE", amount: platformRevenue, balanceAfter: pw2.balance + platformRevenue, description: "Sample campaign revenue (pretend money)", refType: PLATFORM_REF, refId: PLATFORM_REF });
  });
  return { ok: true, users: users.length, campaigns: campaigns.length, posts: posts.length, events: events.length, claims: claims.length, redeemed, signIn: !!process.env.DEMO_PASSWORD };
}

export async function removeDemo() {
  const rows = await db.select({ id: schema.users.id }).from(schema.users).where(like(schema.users.email, EMAIL_LIKE));
  const ids = rows.map((r) => r.id);
  await db.transaction(async (tx) => {
    const pw = await platformWallet(tx);
    const [{ n }] = await tx.select({ n: sql<number>`coalesce(sum(${schema.ledger.amount}),0)::int` }).from(schema.ledger).where(eq(schema.ledger.refType, PLATFORM_REF));
    if (n) {
      await tx.update(schema.wallets).set({ balance: sql`${schema.wallets.balance} - ${n}` }).where(eq(schema.wallets.id, pw.id));
      await tx.delete(schema.ledger).where(eq(schema.ledger.refType, PLATFORM_REF));
    }
    await tx.delete(schema.fraudAlerts).where(sql`${schema.fraudAlerts.details}->>'sample' = 'true'`);
    if (ids.length) {
      await tx.delete(schema.wallets).where(inArray(schema.wallets.userId, ids));
      await tx.delete(schema.users).where(inArray(schema.users.id, ids));
    }
  });
  return { removed: ids.length };
}
