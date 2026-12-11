// Development seed: demo businesses, creators, a viewer and live campaigns in Indore + Mumbai.
// NEVER run in production. Usage: npm run seed   (server must be running on TEST_BASE / localhost:3000)
import "./env";
import { execSync } from "child_process";
import { existsSync, mkdirSync, readFileSync } from "fs";

if (process.env.NODE_ENV === "production") { console.error("Refusing to seed a production database."); process.exit(1); }
const BASE = process.env.TEST_BASE ?? "http://localhost:3000";

class C {
  cookie = "";
  async req(method: string, path: string, body?: unknown, form?: FormData) {
    const r = await fetch(BASE + path, { method, headers: { ...(form ? {} : { "Content-Type": "application/json" }), Cookie: this.cookie, "x-device-id": Math.random().toString(36), "x-forwarded-for": `10.9.${Math.floor(Math.random()*250)}.${Math.floor(Math.random()*250)}` }, body: form ?? (body ? JSON.stringify(body) : undefined) });
    const sc = r.headers.get("set-cookie"); if (sc) this.cookie = sc.split(";")[0];
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${path}: ${j.error}`);
    return j;
  }
}
const VID = "fixtures/seed";
function video(name: string, c1: string, c2: string) {
  mkdirSync(VID, { recursive: true });
  const out = `${VID}/${name}.mp4`;
  if (!existsSync(out)) execSync(`ffmpeg -y -loglevel error -f lavfi -i "gradients=s=720x1280:c0=${c1}:c1=${c2}:x0=0:y0=0:x1=720:y1=1280:d=6:speed=0.02" -f lavfi -i "anoisesrc=d=6:a=0.02" -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac -shortest ${out}`);
  return out;
}
async function post(c: C, file: string, fields: Record<string, string>) {
  const buf = readFileSync(file);
  const init = await c.req("POST", "/api/uploads", { type: "video/mp4", size: buf.length });
  for (let n = 0; n < init.chunks; n++) {
    const r = await fetch(BASE + `/api/uploads/${init.id}/${n}`, { method: "PUT", headers: { Cookie: c.cookie }, body: buf.subarray(n * init.chunkSize, (n + 1) * init.chunkSize) });
    if (!r.ok) throw new Error(`upload ${file} failed: ${r.status}`);
  }
  return (await c.req("POST", "/api/posts", { uploads: [init.id], durationSec: 6, ...fields })).post;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const pw = "demo12345";
  const mk = async (email: string, body: object) => {
    const c = new C();
    try { await c.req("POST", "/api/auth/register", { email, password: pw, acceptTerms: true, ...body }); }
    catch { await c.req("POST", "/api/auth/login", { email, password: pw }); }
    return c;
  };
  const admin = await mk("admin@adiverse.dev", { name: "Adiverse Admin", role: "viewer", city: "Indore" });
  execSync("npx tsx scripts/make-admin.ts admin@adiverse.dev SUPERADMIN", { stdio: "inherit" });
  const cafe = await mk("cafe@adiverse.dev", { name: "Riya Sharma", role: "business", city: "Indore", businessName: "Chai Sutta Corner", businessCategory: "cafe" });
  const gym = await mk("gym@adiverse.dev", { name: "Arjun Patel", role: "business", city: "Indore", businessName: "IronHouse Gym", businessCategory: "fitness" });
  const shoes = await mk("shoes@adiverse.dev", { name: "Kabir Mehta", role: "business", city: "Mumbai", businessName: "Stride Sneakers", businessCategory: "fashion" });
  const creator = await mk("creator@adiverse.dev", { name: "Neha Verma", role: "creator", city: "Indore" });
  const viewer = await mk("viewer@adiverse.dev", { name: "Aman Gupta", role: "viewer", city: "Indore" });
  await cafe.req("PATCH", "/api/me", { lat: 22.7244, lng: 75.8839, business: { name: "Chai Sutta Corner", category: "cafe", address: "56 Dukan, Vijay Nagar, Indore", whatsapp: "+919876543210", website: "" } });
  await viewer.req("PATCH", "/api/me", { lat: 22.7196, lng: 75.8577, interests: ["cafe", "food", "fitness"] });
  await creator.req("PATCH", "/api/me", { bio: "Indore food and cafe reels. Started last month." });

  const campaign = async (c: C, body: object) => {
    console.log("campaign", (body as { title: string }).title);
    await c.req("POST", "/api/wallet/topup", { amount: 20000 });
    return (await c.req("POST", "/api/campaigns", { submit: true, days: 14, ...body })).campaign;
  };
  const c1 = await campaign(cafe, { title: "Free cookie week", objective: "FOOT_TRAFFIC", category: "cafe", offerTitle: "Free cookie with any chai", offerDetails: "One per person. Show your code at the counter.", ctaType: "CLAIM_DEAL", scope: "LOCAL", centerLat: 22.7244, centerLng: 75.8839, radiusKm: 8, allowExpansion: true, maxScope: "STATE", mediaBudget: 4000, creatorBudget: 2000, rewardBudget: 1500, rewardPerRedeem: 25, openToCreators: true, creatorModel: "CPM", creatorRate: 60, brief: "Show the kulhad chai and the cookie. Real reactions, no scripts." });
  const c2 = await campaign(gym, { title: "7-day free trial", objective: "FOOT_TRAFFIC", category: "fitness", offerTitle: "First week free, no joining fee", offerDetails: "New members only.", ctaType: "WHATSAPP", whatsapp: "+919876500000", scope: "CITY", cities: ["Indore"], mediaBudget: 3000, openToCreators: true, creatorBudget: 1500, creatorModel: "FIXED", creatorRate: 500, brief: "Film a workout at IronHouse." });
  const c3 = await campaign(shoes, { title: "Winter drop", objective: "CONVERSIONS", category: "fashion", offerTitle: "Stride Runner, 20% off this week", ctaType: "SHOP", ctaUrl: "https://example.com/stride", scope: "INDIA", mediaBudget: 8000 });

  const p1 = await post(cafe, video("cafe", "0xff9f1c", "0x7a2e0e"), { caption: "Kulhad chai + a warm cookie, on us ☕ Vijay Nagar #indore #chai", category: "cafe", campaignId: c1.id });
  const p2 = await post(gym, video("gym", "0x111827", "0x6d4aff"), { caption: "Your first week at IronHouse is free 💪 #indore #fitness", category: "fitness", campaignId: c2.id });
  const p3 = await post(shoes, video("shoes", "0x12a877", "0x0f0c29"), { caption: "Stride Runner is back. Built for Mumbai monsoons and Delhi winters.", category: "fashion", campaignId: c3.id });
  await post(creator, video("creator1", "0xe5484d", "0xffb627"), { caption: "Best poha in Indore? Sarafa at 11pm hits different #indore #food", category: "food" });
  await post(viewer, video("viewer1", "0x6d4aff", "0xece8ff"), { caption: "Rajwada evenings 🌇 #indore", category: "travel" });
  console.log("Waiting for videos to transcode…");
  await sleep(20000);
  for (const c of [c1, c2, c3]) await admin.req("POST", "/api/admin/campaigns", { id: c.id, action: "approve" });
  const app = await creator.req("POST", `/api/campaigns/${c1.id}/apply`, { pitch: "I post Indore cafe reels daily." });
  await cafe.req("POST", `/api/applications/${app.application.id}`, { approve: true });
  await viewer.req("POST", `/api/posts/${p1.id}/like`, {});
  await viewer.req("POST", `/api/posts/${p1.id}/comments`, { text: "Going there after college today!" });
  const cl = await viewer.req("POST", `/api/posts/${p1.id}/claim`, {});
  console.log(`\nSeeded. Log in with any of these (password ${pw}):
  admin@adiverse.dev   · super admin
  cafe@adiverse.dev    · business (Chai Sutta Corner, Indore)
  gym@adiverse.dev     · business (IronHouse Gym, Indore)
  shoes@adiverse.dev   · business (Stride Sneakers, Mumbai)
  creator@adiverse.dev · creator (approved for the cafe brief)
  viewer@adiverse.dev  · viewer in Indore (claimed code ${cl.code})`);
  void p2; void p3;
}
main().catch((e) => { console.error(e); process.exit(1); });
