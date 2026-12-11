// Settlement job: pays creators from campaign pools, books platform revenue, expands successful
// campaigns to the next Verse, closes finished campaigns with refunds, and releases matured earnings.
// Safe to run repeatedly (e.g. every 10 minutes via cron: `npm run settle`).
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSettings } from "./config";
import { ensureWallet, platformWallet, post, addPending, releaseMatured } from "./wallet";
import { effectiveScope } from "./feed";
import { reverseCity, verseRank } from "./geo";
import { audit } from "./auth";

const C = schema.campaigns, E = schema.events;

async function mediaBooked(campaignId: string) {
  const [r] = await db.select({ n: sql<number>`coalesce(sum(${schema.ledger.amount}),0)::int` }).from(schema.ledger)
    .where(and(eq(schema.ledger.type, "MEDIA_REVENUE"), eq(schema.ledger.refId, campaignId)));
  return r.n;
}

export async function settleCampaign(id: string) {
  const s = await getSettings();
  const c = await db.query.campaigns.findFirst({ where: eq(C.id, id) });
  if (!c || !["ACTIVE", "PAUSED", "COMPLETED"].includes(c.status) || c.settledAt) return;
  const pw = await platformWallet();

  // 1. Book media revenue (whole paise only).
  const booked = await mediaBooked(c.id);
  const due = Math.floor(c.mediaSpent) - booked;
  if (due > 0) await db.transaction((tx) => post(tx, pw.id, due, "MEDIA_REVENUE", `Media delivery: ${c.title}`, { type: "campaign", id: c.id }));

  // 2. Creator performance payouts.
  const subs = await db.select().from(schema.submissions).where(and(eq(schema.submissions.campaignId, c.id), eq(schema.submissions.status, "APPROVED")));
  const evType = c.creatorModel === "CPM" ? "VIEW" : c.creatorModel === "CPC" ? "CLICK" : c.creatorModel === "CPA" ? "REDEEM" : null;
  for (const sub of subs) {
    if (!evType) continue;
    await db.transaction(async (tx) => {
      const fresh = (await tx.query.campaigns.findFirst({ where: eq(C.id, c.id) }))!;
      const evs = await tx.select({ id: E.id }).from(E).where(and(eq(E.postId, sub.postId), eq(E.type, evType), eq(E.valid, true), eq(E.settled, false)));
      if (!evs.length) return;
      let gross = c.creatorModel === "CPM" ? Math.floor((evs.length * c.creatorRate) / 1000) : evs.length * c.creatorRate;
      gross = Math.min(gross, fresh.creatorBudget - fresh.creatorSpent);
      // CPM pays in whole paise; leave sub-paisa views unsettled for the next run.
      if (gross <= 0) return;
      const settleN = c.creatorModel === "CPM" ? Math.min(evs.length, Math.ceil((gross * 1000) / c.creatorRate)) : Math.min(evs.length, Math.floor(gross / c.creatorRate));
      await tx.update(E).set({ settled: true }).where(inArray(E.id, evs.slice(0, settleN).map((e) => e.id)));
      const fee = Math.round((gross * s.creatorFeePct) / 100);
      const cw = await ensureWallet(sub.creatorId, tx);
      await addPending(tx, cw.id, gross - fee, "CREATOR_EARNING", `${c.title}: ${settleN} ${evType.toLowerCase()}s`, new Date(Date.now() + s.earningHoldDays * 864e5), { type: "submission", id: sub.id });
      if (fee) await post(tx, pw.id, fee, "PLATFORM_FEE", `Creator marketplace fee: ${c.title}`, { type: "campaign", id: c.id });
      await tx.update(C).set({ creatorSpent: sql`${C.creatorSpent} + ${gross}`, feesCharged: sql`${C.feesCharged} + ${fee}` }).where(eq(C.id, c.id));
      await tx.update(schema.submissions).set({ earnedGross: sql`${schema.submissions.earnedGross} + ${gross}` }).where(eq(schema.submissions.id, sub.id));
    });
  }

  // 3. Organic expansion: strong engagement unlocks the next Verse, up to the advertiser's max.
  const cur = (await db.query.campaigns.findFirst({ where: eq(C.id, c.id) }))!;
  if (cur.status === "ACTIVE" && cur.allowExpansion && verseRank(effectiveScope(cur)) < verseRank(cur.maxScope)) {
    const [st] = await db.select({
      imp: sql<number>`sum(${schema.posts.impressions})::int`,
      eng: sql<number>`sum(${schema.posts.likeCount} + 2*${schema.posts.saveCount} + 3*${schema.posts.shareCount} + 3*${schema.posts.clickCount} + 5*${schema.posts.claimCount})::int`,
    }).from(schema.posts).where(eq(schema.posts.campaignId, c.id));
    const needed = s.testAudienceImpressions * (cur.expansionStage + 1);
    if ((st.imp ?? 0) >= needed && (st.eng ?? 0) / Math.max(1, st.imp) >= s.expansionEngagementThreshold) {
      const home = cur.centerLat != null && cur.centerLng != null ? reverseCity(cur.centerLat, cur.centerLng) : null;
      const cities = home && !cur.cities.includes(home.name) ? [...cur.cities, home.name] : cur.cities;
      const states = home && !cur.states.includes(home.state) ? [...cur.states, home.state] : cur.states;
      await db.update(C).set({ expansionStage: cur.expansionStage + 1, cities, states }).where(eq(C.id, c.id));
      await audit(null, "campaign.expanded", c.id, { from: effectiveScope(cur), stage: cur.expansionStage + 1, impressions: st.imp, engagement: st.eng });
    }
  }

  // 4. Close finished campaigns and refund what wasn't used.
  const fin = (await db.query.campaigns.findFirst({ where: eq(C.id, c.id) }))!;
  const ended = fin.endAt.getTime() <= Date.now();
  const exhausted = fin.mediaSpent >= fin.mediaBudget - 1 && fin.creatorSpent >= fin.creatorBudget && fin.rewardSpent >= fin.rewardBudget;
  if (ended || exhausted || fin.status === "COMPLETED") {
    // final media booking
    const b2 = await mediaBooked(fin.id);
    const used = Math.ceil(fin.mediaSpent);
    if (used - b2 > 0) await db.transaction((tx) => post(tx, pw.id, used - b2, "MEDIA_REVENUE", `Media delivery: ${fin.title}`, { type: "campaign", id: fin.id }));
    const refund = (fin.mediaBudget - used) + (fin.creatorBudget - fin.creatorSpent) + (fin.rewardBudget - fin.rewardSpent);
    await db.transaction(async (tx) => {
      const aw = await ensureWallet(fin.advertiserId, tx);
      if (refund > 0) await post(tx, aw.id, refund, "CAMPAIGN_REFUND", `Unused budget returned: ${fin.title}`, { type: "campaign", id: fin.id });
      await tx.update(C).set({ status: "COMPLETED", settledAt: new Date() }).where(eq(C.id, fin.id));
    });
  }
}

export async function runSettlement() {
  const live = await db.select({ id: C.id }).from(C).where(inArray(C.status, ["ACTIVE", "PAUSED", "COMPLETED"]));
  for (const c of live) await settleCampaign(c.id);
  const released = await releaseMatured();
  return { campaigns: live.length, released };
}
