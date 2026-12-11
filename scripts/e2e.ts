// End-to-end API test. Starts from an empty database and walks the whole money flow.
// Run against a live server: `npm run dev` in one terminal, then `npm test`.
import "./env";
import { readFileSync } from "fs";
import { execSync } from "child_process";

const BASE = process.env.TEST_BASE ?? "http://localhost:3000";
let passed = 0;
const fails: string[] = [];
function check(name: string, cond: unknown, extra?: unknown) {
  if (cond) { passed++; console.log("  ✓", name); }
  else { fails.push(name); console.log("  ✗", name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ""); }
}

class Client {
  cookie = ""; device = `dev-${Math.random().toString(36).slice(2)}`;
  constructor(public label: string, public ip = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`) {}
  async req(method: string, path: string, data?: unknown, form?: FormData) {
    const res = await fetch(BASE + path, {
      method,
      headers: { ...(form ? {} : { "Content-Type": "application/json" }), Cookie: this.cookie, "x-device-id": this.device, "x-forwarded-for": this.ip },
      body: form ?? (data ? JSON.stringify(data) : undefined),
    });
    const set = res.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0];
    const json = res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text();
    return { status: res.status, ...(typeof json === "object" ? json : { text: json }) } as any;
  }
  get = (p: string) => this.req("GET", p);
  post = (p: string, d?: unknown) => this.req("POST", p, d ?? {});
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stamp = Date.now().toString(36);
const INDORE = { lat: 22.7196, lng: 75.8577 };

async function upload(c: Client, file: string, fields: Record<string, string>) {
  const buf = readFileSync(file);
  const type = file.endsWith(".mp4") ? "video/mp4" : "image/jpeg";
  const init = await c.post("/api/uploads", { type, size: buf.length });
  if (init.status !== 201) return init;
  for (let n = 0; n < init.chunks; n++) {
    const res = await fetch(BASE + `/api/uploads/${init.id}/${n}`, { method: "PUT", headers: { Cookie: c.cookie, "x-forwarded-for": c.ip }, body: buf.subarray(n * init.chunkSize, (n + 1) * init.chunkSize) });
    if (!res.ok) return { status: res.status, ...(await res.json()) };
  }
  return c.post("/api/posts", { uploads: [init.id], durationSec: type.startsWith("video") ? 4 : undefined, ...fields });
}
async function waitPublished(c: Client, id: string, want = "PUBLISHED") {
  for (let i = 0; i < 60; i++) { const r = await c.get(`/api/posts/${id}`); if (r.post?.status === want || r.post?.status === "FAILED") return r.post.status; await sleep(1000); }
  return "TIMEOUT";
}

async function main() {
  console.log(`\nAdiverse E2E against ${BASE}\n`);
  const reg = (c: Client, role: string, extra: object = {}) => c.post("/api/auth/register", { name: `${c.label} ${stamp}`, email: `${c.label}.${stamp}@test.adiverse.app`, password: "password123", role, city: "Indore", acceptTerms: true, ...extra });

  console.log("Accounts");
  const admin = new Client("admin"), biz = new Client("cafe"), creator = new Client("creator"), viewer = new Client("viewer"), friend = new Client("friend"), mumbai = new Client("mumbai");
  const a = await reg(admin, "viewer");
  execSync(`npx tsx scripts/make-admin.ts admin.${stamp}@test.adiverse.app SUPERADMIN`, { stdio: "ignore" });
  const b = await reg(biz, "business", { businessName: `Chai Point ${stamp}`, businessCategory: "cafe" });
  check("business registers", b.status === 201 && b.user.isAdvertiser, b);
  check("creator registers with zero followers", (await reg(creator, "creator")).status === 201);
  const v = await reg(viewer, "viewer");
  check("viewer registers", v.status === 201);
  const fr = await reg(friend, "viewer", { referralCode: v.user.referralCode });
  check("friend registers with referral code", fr.status === 201 && fr.user.referredById === v.user.id, fr);
  check("mumbai viewer registers", (await reg(mumbai, "viewer", { city: "Mumbai" })).status === 201);
  check("duplicate email rejected", (await reg(viewer, "viewer")).status === 400);
  check("weak password rejected", (await viewer.post("/api/auth/register", { name: "x y", email: `w${stamp}@t.co`, password: "123", role: "viewer", acceptTerms: true })).status === 400);
  for (const c of [viewer, friend]) await c.req("PATCH", "/api/me", { ...INDORE, interests: ["cafe", "food"], birthYear: 2000 });
  await biz.req("PATCH", "/api/me", INDORE);
  check("admin role applied", (await admin.get("/api/admin/overview")).status === 200);
  check("non-admin blocked from admin", (await viewer.get("/api/admin/overview")).status === 403);

  console.log("\nWallet & campaign launch");
  check("cannot launch without funds", (await biz.post("/api/campaigns", campaignBody(true))).status === 400);
  const t = await biz.post("/api/wallet/topup", { amount: 10000 });
  check("test-mode top-up credits ₹10,000", t.mode === "test" && t.credited === 1000000, t);
  const plan = await biz.post("/api/ai/plan", { prompt: "I have opened a new cafe in Indore. My budget is ₹5,000. I want to attract customers within 5 km." });
  check("AI planner reads budget, radius, city, category", plan.plan?.scope === "LOCAL" && plan.plan.radiusKm === 5 && plan.plan.category === "cafe" && plan.plan.mediaBudget + plan.plan.creatorBudget + plan.plan.rewardBudget === 5000, plan.plan);
  check("AI planner returns estimate ranges", plan.estimate?.impressions?.high >= plan.estimate?.impressions?.low, plan.estimate);
  const camp = await biz.post("/api/campaigns", campaignBody(true));
  check("campaign submitted for review", camp.status === 201 && camp.campaign.status === "PENDING_REVIEW", camp);
  const cid = camp.campaign.id;
  let w = await biz.get("/api/wallet");
  check("₹6,000 budget held from wallet", w.wallet.balance === 400000, w.wallet);
  const cr = await upload(biz, "fixtures/sample.mp4", { caption: "Free cookie with any coffee ☕ #indore #cafe", category: "cafe", campaignId: cid });
  check("advertiser creative uploaded", cr.status === 201, cr);
  check("video published", (await waitPublished(biz, cr.post.id)) === "PUBLISHED");
  const media = await fetch(BASE + cr.post.mediaUrls[0], { headers: { Range: "bytes=0-99" } });
  check("video streams with range requests", media.status === 206 && (await media.arrayBuffer()).byteLength === 100, media.status);
  check("upload rejects a fake video", (await (async () => { const i = await biz.post("/api/uploads", { type: "video/mp4", size: 10 }); const r = await fetch(BASE + `/api/uploads/${i.id}/0`, { method: "PUT", headers: { Cookie: biz.cookie }, body: "not a video" }); return r.status; })()) === 400);
  check("ad not in feed before approval", !(await viewer.get("/api/feed?verse=LOCAL")).items.some((i: any) => i.id === cr.post.id));
  check("admin approves campaign", (await admin.post("/api/admin/campaigns", { id: cid, action: "approve" })).ok);

  console.log("\nVerses & follower-free distribution");
  const feed = await viewer.get("/api/feed?verse=LOCAL");
  const ad = feed.items.find((i: any) => i.id === cr.post.id);
  check("Indore viewer sees the LocalVerse ad", !!ad, feed.items.map((i: any) => i.id));
  check("ad clearly labelled sponsored with offer", ad?.isSponsored && ad.campaign?.offerTitle, ad);
  check("ad explains why it's shown", ad?.why?.length > 0, ad?.why);
  check("Mumbai viewer does NOT see a 5 km Indore ad", !(await mumbai.get("/api/feed?verse=GLOBAL")).items.some((i: any) => i.id === cr.post.id));
  check("advertiser doesn't see own ad", !(await biz.get("/api/feed?verse=LOCAL")).items.some((i: any) => i.id === cr.post.id));

  console.log("\nAnti-fraud");
  const e1 = await viewer.post(`/api/posts/${cr.post.id}/event`, { type: "IMPRESSION" });
  check("first impression valid", e1.valid === true, e1);
  const e2 = await viewer.post(`/api/posts/${cr.post.id}/event`, { type: "IMPRESSION" });
  check("repeat impression within 30 min blocked", e2.valid === false && e2.reason === "duplicate", e2);
  check("1-second 'view' rejected", (await viewer.post(`/api/posts/${cr.post.id}/event`, { type: "VIEW", watchMs: 1000 })).reason === "too_short");
  check("3-second view counted", (await viewer.post(`/api/posts/${cr.post.id}/event`, { type: "VIEW", watchMs: 3000 })).valid);
  check("advertiser self-impression blocked", (await biz.post(`/api/posts/${cr.post.id}/event`, { type: "IMPRESSION" })).reason === "self_engagement");
  check("click counted", (await viewer.post(`/api/posts/${cr.post.id}/event`, { type: "CLICK" })).valid);
  check("second click same day blocked", (await viewer.post(`/api/posts/${cr.post.id}/event`, { type: "CLICK" })).valid === false);
  check("like toggles on", (await viewer.post(`/api/posts/${cr.post.id}/like`)).active === true);
  check("comment posted", (await viewer.post(`/api/posts/${cr.post.id}/comments`, { text: "Going tomorrow!" })).status === 201);

  console.log("\nDeals, cashback, referrals");
  await admin.req("POST", "/api/admin/settings", { earningHoldDays: 0 }); // test runs instantly; production default is 7 days
  const cl = await friend.post(`/api/posts/${cr.post.id}/claim`);
  check("friend claims deal and gets a code", cl.status === 201 && cl.code?.length === 8, cl);
  check("claiming twice returns the same code", (await friend.post(`/api/posts/${cr.post.id}/claim`)).code === cl.code);
  check("advertiser cannot claim own deal", (await biz.post(`/api/posts/${cr.post.id}/claim`)).status === 400);
  // platform needs some revenue to fund referral rewards → happens after first settlement; settle now
  await admin.post("/api/admin/settle");
  const rd = await biz.post(`/api/campaigns/${cid}/redeem`, { code: cl.code });
  check("business redeems code at counter", rd.ok && rd.reward === 2000, rd);
  check("same code can't be redeemed twice", (await biz.post(`/api/campaigns/${cid}/redeem`, { code: cl.code })).status === 400);
  check("bogus code rejected", (await biz.post(`/api/campaigns/${cid}/redeem`, { code: "ZZZZZZZZ" })).status === 400);
  const fw = await friend.get("/api/wallet");
  check("₹20 cashback held for review in friend's wallet", fw.wallet.pending === 2000, fw.wallet);

  console.log("\nCreator marketplace (no follower minimum)");
  const mk = await creator.get("/api/marketplace");
  check("open campaign listed in marketplace", mk.campaigns.some((c: any) => c.id === cid), mk);
  check("can't submit before approval", (await upload(creator, "fixtures/sample.mp4", { caption: "x", category: "cafe", campaignId: cid })).status === 403);
  const ap = await creator.post(`/api/campaigns/${cid}/apply`, { pitch: "Indore food vlogger, new account" });
  check("creator applies", ap.status === 201, ap);
  check("advertiser approves application", (await biz.post(`/api/applications/${ap.application.id}`, { approve: true })).ok);
  const sp = await upload(creator, "fixtures/sample.mp4", { caption: "Tried the new chai point 🔥 #indore", category: "cafe", campaignId: cid });
  check("creator submits video", sp.status === 201, sp);
  check("submission waits for review", (await waitPublished(creator, sp.post.id, "PENDING_REVIEW")) === "PENDING_REVIEW");
  const det = await biz.get(`/api/campaigns/${cid}`);
  const sub = det.posts.find((p: any) => p.id === sp.post.id)?.submission;
  check("advertiser sees submission", !!sub, det.posts);
  check("advertiser approves submission", (await biz.post(`/api/submissions/${sub.id}`, { approve: true })).ok);
  // 25 distinct people watch the creator's video → CPM payout
  const watchers: Client[] = [];
  for (let i = 0; i < 25; i++) { const c = new Client(`w${i}`); await reg(c, "viewer"); await c.req("PATCH", "/api/me", INDORE); watchers.push(c); }
  let views = 0;
  for (const c of watchers) { await c.post(`/api/posts/${sp.post.id}/event`, { type: "IMPRESSION" }); if ((await c.post(`/api/posts/${sp.post.id}/event`, { type: "VIEW", watchMs: 3500 })).valid) views++; }
  check("25 genuine views recorded", views === 25, views);
  await admin.post("/api/admin/settle");
  await admin.post("/api/admin/settle"); // release matured holds
  const cd = await creator.get("/api/creator");
  // ₹60 per 1,000 views × 25 = ₹1.50 gross → 85% after 15% fee = ₹1.27 (rounded)
  check("creator paid per verified view minus 15% fee", cd.wallet.balance === 150 - Math.round(150 * 0.15), cd.wallet);

  console.log("\nMoney conservation & transparency");
  const d2 = await biz.get(`/api/campaigns/${cid}`);
  check("analytics count unique reach", d2.totals.uniqueReach >= 26, d2.totals);
  check("blocked events reported to advertiser", d2.totals.blockedEvents >= 3, d2.totals);
  const end = await biz.post(`/api/campaigns/${cid}/end`);
  check("advertiser ends campaign early", end.ok, end);
  const d3 = await biz.get(`/api/campaigns/${cid}`);
  w = await biz.get("/api/wallet");
  const m = d3.money;
  const refund = w.entries.filter((e: any) => e.type === "CAMPAIGN_REFUND").reduce((s: number, e: any) => s + e.amount, 0);
  check("hold = media + creators + rewards + refund (no paise lost)", m.reserved === m.media.spent + m.creators.spent + m.rewards.spent + refund, { m, refund });
  check("unused budget returned to wallet", w.wallet.balance === 400000 + refund, { bal: w.wallet.balance, refund });

  console.log("\nWithdrawals");
  const vw = await friend.get("/api/wallet");
  check("friend's cashback released after hold", vw.wallet.balance === 2000, vw.wallet);
  await admin.req("POST", "/api/admin/settings", { minWithdrawal: 1000 });
  check("invalid UPI rejected", (await friend.post("/api/wallet/withdraw", { method: "UPI", amount: 20, upiId: "nope" })).status === 400);
  const wd = await friend.post("/api/wallet/withdraw", { method: "UPI", amount: 20, upiId: "friend@okaxis" });
  check("withdrawal requested", wd.status === 201, wd);
  check("can't overdraw", (await friend.post("/api/wallet/withdraw", { method: "UPI", amount: 20, upiId: "friend@okaxis" })).status === 400);
  check("paid needs approval first", (await admin.post("/api/admin/withdrawals", { id: wd.withdrawal.id, action: "paid", payoutRef: "UTR1" })).status === 400);
  await admin.post("/api/admin/withdrawals", { id: wd.withdrawal.id, action: "approve" });
  check("admin marks withdrawal paid with UTR", (await admin.post("/api/admin/withdrawals", { id: wd.withdrawal.id, action: "paid", payoutRef: "UTR123456" })).ok);

  console.log("\nModeration & privacy");
  const p2 = await upload(viewer, "fixtures/sample.jpg", { caption: "My first post #hello", category: "general" });
  check("image post publishes instantly", p2.status === 201 && p2.post.status === "PUBLISHED", p2);
  check("report filed", (await friend.post(`/api/posts/${p2.post.id}/report`, { reason: "spam" })).status === 201);
  const reps = await admin.get("/api/admin/reports");
  const rep = reps.reports.find((r: any) => r.post.id === p2.post.id);
  check("admin removes reported post", (await admin.post("/api/admin/reports", { id: rep.r.id, action: "remove_post" })).ok);
  check("removed post gone", (await friend.get(`/api/posts/${p2.post.id}`)).status === 404);
  const ex = await viewer.req("GET", "/api/me/export");
  check("data export works", ex.profile?.id === v.user.id, Object.keys(ex));
  const vwal = await viewer.get("/api/wallet");
  if (vwal.wallet.balance + vwal.wallet.pending > 0) check("deletion blocked while money is in the wallet", (await viewer.req("DELETE", "/api/me", { password: "password123" })).status === 400);
  check("account deletion needs password", (await mumbai.req("DELETE", "/api/me", { password: "wrong" })).status === 400);
  check("account deleted", (await mumbai.req("DELETE", "/api/me", { password: "password123" })).ok);
  check("deleted account can't log in", (await mumbai.post("/api/auth/login", { email: `mumbai.${stamp}@test.adiverse.app`, password: "password123" })).status === 401);
  const ov = await admin.get("/api/admin/overview");
  check("admin overview shows platform revenue", ov.money.platformRevenue > 0, ov.money);

  await admin.req("POST", "/api/admin/settings", { earningHoldDays: 7, minWithdrawal: 10000 }); // restore defaults
  console.log(`\n${passed} passed, ${fails.length} failed`);
  if (fails.length) { console.log("Failed:\n - " + fails.join("\n - ")); process.exit(1); }
}

function campaignBody(submit: boolean) {
  return {
    submit, title: "Free cookie week", objective: "FOOT_TRAFFIC", category: "cafe", offerTitle: "Free cookie with any coffee", offerDetails: "Show your code at the counter.",
    ctaType: "CLAIM_DEAL", scope: "LOCAL", centerLat: INDORE.lat, centerLng: INDORE.lng, radiusKm: 5, allowExpansion: true, maxScope: "STATE",
    mediaBudget: 3000, creatorBudget: 2000, rewardBudget: 1000, rewardPerRedeem: 20, openToCreators: true, creatorModel: "CPM", creatorRate: 60,
    brief: "Show our chai and cookies. Keep it real.", days: 7,
  };
}
main().catch((e) => { console.error(e); process.exit(1); });
