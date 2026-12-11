import { z } from "zod";
import { and, desc, eq, gte, ilike, or, sql, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok, body, bad, notFound } from "@/lib/http";
import { requireAdmin, audit, publicUser } from "@/lib/auth";
import { DEFAULT_SETTINGS, getSettings, setSetting } from "@/lib/config";
import { ensureWallet, post } from "@/lib/wallet";
import { runSettlement } from "@/lib/settle";
import { loadDemo, removeDemo } from "@/lib/demo";

const count = (t: Parameters<typeof db.select>[0] extends never ? never : any, where?: any) =>
  db.select({ n: sql<number>`count(*)::int` }).from(t).where(where).then((r) => r[0].n);

export const GET = route(async (req, { params }) => {
  const { resource } = await params;
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();

  if (resource === "overview") {
    await requireAdmin(req);
    const day = new Date(Date.now() - 864e5), month = new Date(Date.now() - 30 * 864e5);
    const pw = await db.query.wallets.findFirst({ where: eq(schema.wallets.kind, "PLATFORM") });
    const [spend] = await db.select({ media: sql<number>`coalesce(sum(ceil(${schema.campaigns.mediaSpent})),0)::int`, creators: sql<number>`coalesce(sum(${schema.campaigns.creatorSpent}),0)::int`, rewards: sql<number>`coalesce(sum(${schema.campaigns.rewardSpent}),0)::int`, fees: sql<number>`coalesce(sum(${schema.campaigns.feesCharged}),0)::int` }).from(schema.campaigns);
    const [rev] = await db.select({ n: sql<number>`coalesce(sum(${schema.ledger.amount}),0)::int` }).from(schema.ledger).where(inArray(schema.ledger.type, ["MEDIA_REVENUE", "PLATFORM_FEE"]));
    const [ev] = await db.select({ imp: sql<number>`count(*) filter (where type='IMPRESSION' and valid)::int`, eng: sql<number>`count(*) filter (where type in ('CLICK','SHARE','CLAIM','REDEEM') and valid)::int`, blocked: sql<number>`count(*) filter (where not valid)::int` }).from(schema.events);
    const [payouts] = await db.select({ n: sql<number>`coalesce(sum(${schema.withdrawals.amount}) filter (where status='PAID'),0)::int`, pending: sql<number>`coalesce(sum(${schema.withdrawals.amount}) filter (where status in ('REQUESTED','APPROVED')),0)::int`, pendingN: sql<number>`count(*) filter (where status in ('REQUESTED','APPROVED'))::int` }).from(schema.withdrawals);
    const growth = await db.execute(sql`select to_char(date_trunc('day', created_at),'MM-DD') d, count(*)::int n from users where created_at > now() - interval '14 days' group by 1 order by 1`);
    return ok({
      users: { total: await count(schema.users, eq(schema.users.status, "ACTIVE")), active24h: await count(schema.users, gte(schema.users.lastActiveAt, day)), active30d: await count(schema.users, gte(schema.users.lastActiveAt, month)), creators: await count(schema.users, eq(schema.users.isCreator, true)), advertisers: await count(schema.users, eq(schema.users.isAdvertiser, true)) },
      campaigns: { active: await count(schema.campaigns, eq(schema.campaigns.status, "ACTIVE")), pendingReview: await count(schema.campaigns, eq(schema.campaigns.status, "PENDING_REVIEW")) },
      money: { adSpend: spend.media + spend.creators + spend.rewards, ...spend, platformRevenue: rev.n, platformWallet: pw?.balance ?? 0, payoutsPaid: payouts.n, payoutsPending: payouts.pending, withdrawalsPending: payouts.pendingN },
      engagement: { impressions: ev.imp, actions: ev.eng, blockedEvents: ev.blocked },
      queues: { reports: await count(schema.reports, eq(schema.reports.status, "OPEN")), fraud: await count(schema.fraudAlerts, eq(schema.fraudAlerts.status, "OPEN")) },
      growth: growth.rows,
    });
  }
  if (resource === "users") {
    await requireAdmin(req, "ADMIN");
    const rows = await db.select().from(schema.users).where(q ? or(ilike(schema.users.email, `%${q}%`), ilike(schema.users.handle, `%${q}%`), ilike(schema.users.name, `%${q}%`)) : undefined).orderBy(desc(schema.users.createdAt)).limit(100);
    const biz = await db.select().from(schema.businesses).where(rows.length ? inArray(schema.businesses.userId, rows.map((r) => r.id)) : sql`false`);
    return ok({ users: rows.map((u) => ({ ...publicUser(u), business: biz.find((b) => b.userId === u.id) ?? null })) });
  }
  if (resource === "campaigns") {
    await requireAdmin(req);
    const status = url.searchParams.get("status");
    const rows = await db.select({ c: schema.campaigns, business: schema.businesses.name, verified: schema.businesses.verified, email: schema.users.email })
      .from(schema.campaigns).innerJoin(schema.users, eq(schema.users.id, schema.campaigns.advertiserId)).leftJoin(schema.businesses, eq(schema.businesses.userId, schema.campaigns.advertiserId))
      .where(status ? eq(schema.campaigns.status, status as "ACTIVE") : undefined).orderBy(desc(schema.campaigns.createdAt)).limit(100);
    const ids = rows.map((r) => r.c.id);
    const creatives = ids.length ? await db.select({ id: schema.posts.id, campaignId: schema.posts.campaignId, thumbnailUrl: schema.posts.thumbnailUrl, caption: schema.posts.caption, status: schema.posts.status }).from(schema.posts).where(inArray(schema.posts.campaignId, ids)) : [];
    return ok({ campaigns: rows.map((r) => ({ ...r, creatives: creatives.filter((p) => p.campaignId === r.c.id) })) });
  }
  if (resource === "reports") {
    await requireAdmin(req);
    const rows = await db.select({ r: schema.reports, post: { id: schema.posts.id, caption: schema.posts.caption, thumbnailUrl: schema.posts.thumbnailUrl, isSponsored: schema.posts.isSponsored, status: schema.posts.status }, reporter: schema.users.handle })
      .from(schema.reports).innerJoin(schema.posts, eq(schema.posts.id, schema.reports.postId)).innerJoin(schema.users, eq(schema.users.id, schema.reports.reporterId))
      .where(eq(schema.reports.status, "OPEN")).orderBy(desc(schema.reports.createdAt)).limit(100);
    return ok({ reports: rows });
  }
  if (resource === "withdrawals") {
    await requireAdmin(req, "ADMIN");
    const rows = await db.select({ w: schema.withdrawals, user: { handle: schema.users.handle, email: schema.users.email, createdAt: schema.users.createdAt } })
      .from(schema.withdrawals).innerJoin(schema.users, eq(schema.users.id, schema.withdrawals.userId)).orderBy(desc(schema.withdrawals.createdAt)).limit(100);
    const openAlerts = await db.select({ userId: schema.fraudAlerts.userId }).from(schema.fraudAlerts).where(eq(schema.fraudAlerts.status, "OPEN"));
    const flagged = new Set(openAlerts.map((a) => a.userId));
    return ok({ withdrawals: rows.map((r) => ({ ...r, flagged: flagged.has(r.w.userId) })) });
  }
  if (resource === "fraud") {
    await requireAdmin(req);
    const rows = await db.select().from(schema.fraudAlerts).orderBy(desc(schema.fraudAlerts.createdAt)).limit(100);
    const reasons = await db.execute(sql`select fraud_reason reason, count(*)::int n from events where not valid and created_at > now() - interval '7 days' group by 1 order by 2 desc`);
    return ok({ alerts: rows, blockedLast7d: reasons.rows });
  }
  if (resource === "settings") {
    await requireAdmin(req, "ADMIN");
    return ok({ settings: await getSettings(), defaults: DEFAULT_SETTINGS });
  }
  if (resource === "audit") {
    await requireAdmin(req, "ADMIN");
    return ok({ logs: await db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.createdAt)).limit(200) });
  }
  throw notFound();
});

export const POST = route(async (req, { params }) => {
  const { resource } = await params;

  if (resource === "campaigns") {
    const admin = await requireAdmin(req);
    const d = await body(req, z.object({ id: z.string(), action: z.enum(["approve", "reject", "pause"]), reason: z.string().max(300).optional() }));
    const c = await db.query.campaigns.findFirst({ where: eq(schema.campaigns.id, d.id) });
    if (!c) throw notFound();
    if (d.action === "approve") {
      if (c.status !== "PENDING_REVIEW") throw bad("Only campaigns waiting for review can be approved.");
      const days = Math.max(1, Math.round((c.endAt.getTime() - c.startAt.getTime()) / 864e5));
      await db.update(schema.campaigns).set({ status: "ACTIVE", startAt: new Date(), endAt: new Date(Date.now() + days * 864e5) }).where(eq(schema.campaigns.id, c.id));
    } else if (d.action === "reject") {
      if (c.status !== "PENDING_REVIEW") throw bad("Only campaigns waiting for review can be rejected.");
      await db.transaction(async (tx) => {
        const w = await ensureWallet(c.advertiserId, tx);
        await post(tx, w.id, c.mediaBudget + c.creatorBudget + c.rewardBudget, "CAMPAIGN_REFUND", `Campaign not approved: ${c.title}`, { type: "campaign", id: c.id });
        await tx.update(schema.campaigns).set({ status: "REJECTED", rejectionReason: d.reason ?? "Doesn't meet ad policies", settledAt: new Date() }).where(eq(schema.campaigns.id, c.id));
      });
    } else {
      await db.update(schema.campaigns).set({ status: "PAUSED" }).where(eq(schema.campaigns.id, c.id));
    }
    await audit(admin.id, `admin.campaign.${d.action}`, c.id, { reason: d.reason });
    return ok({ ok: true });
  }

  if (resource === "reports") {
    const admin = await requireAdmin(req);
    const d = await body(req, z.object({ id: z.string(), action: z.enum(["remove_post", "dismiss"]) }));
    const r = await db.query.reports.findFirst({ where: eq(schema.reports.id, d.id) });
    if (!r) throw notFound();
    if (d.action === "remove_post") {
      await db.update(schema.posts).set({ status: "REMOVED" }).where(eq(schema.posts.id, r.postId));
      await db.update(schema.reports).set({ status: "RESOLVED" }).where(and(eq(schema.reports.postId, r.postId), eq(schema.reports.status, "OPEN")));
    } else await db.update(schema.reports).set({ status: "DISMISSED" }).where(eq(schema.reports.id, d.id));
    await audit(admin.id, `admin.report.${d.action}`, r.postId);
    return ok({ ok: true });
  }

  if (resource === "users") {
    const admin = await requireAdmin(req, "ADMIN");
    const d = await body(req, z.object({ id: z.string(), status: z.enum(["ACTIVE", "SUSPENDED"]).optional(), adminRole: z.enum(["NONE", "MODERATOR", "ADMIN", "SUPERADMIN"]).optional(), verifyBusiness: z.boolean().optional() }));
    if (d.adminRole && admin.adminRole !== "SUPERADMIN") throw bad("Only a super admin can change admin roles.");
    if (d.id === admin.id && (d.status === "SUSPENDED" || d.adminRole)) throw bad("You can't change your own access.");
    if (d.status || d.adminRole) await db.update(schema.users).set({ ...(d.status && { status: d.status }), ...(d.adminRole && { adminRole: d.adminRole }) }).where(eq(schema.users.id, d.id));
    if (d.verifyBusiness !== undefined) await db.update(schema.businesses).set({ verified: d.verifyBusiness }).where(eq(schema.businesses.userId, d.id));
    await audit(admin.id, "admin.user.update", d.id, d);
    return ok({ ok: true });
  }

  if (resource === "withdrawals") {
    const admin = await requireAdmin(req, "ADMIN");
    const d = await body(req, z.object({ id: z.string(), action: z.enum(["approve", "paid", "reject"]), payoutRef: z.string().max(100).optional(), note: z.string().max(300).optional() }));
    const w = await db.query.withdrawals.findFirst({ where: eq(schema.withdrawals.id, d.id) });
    if (!w) throw notFound();
    if (d.action === "approve" && w.status !== "REQUESTED") throw bad("Only new requests can be approved.");
    if (d.action === "paid") {
      if (w.status !== "APPROVED") throw bad("Approve the request before marking it paid.");
      if (!d.payoutRef) throw bad("Add the UPI/bank transfer reference.");
    }
    if (d.action === "reject") {
      if (!["REQUESTED", "APPROVED"].includes(w.status)) throw bad("This withdrawal is already closed.");
      await db.transaction(async (tx) => {
        const wallet = await ensureWallet(w.userId, tx);
        await post(tx, wallet.id, w.amount, "WITHDRAWAL_REVERSAL", "Withdrawal returned to wallet", { type: "withdrawal", id: w.id });
        await tx.update(schema.withdrawals).set({ status: "REJECTED", adminNote: d.note ?? null, updatedAt: new Date() }).where(eq(schema.withdrawals.id, w.id));
      });
    } else {
      await db.update(schema.withdrawals).set({ status: d.action === "approve" ? "APPROVED" : "PAID", payoutRef: d.payoutRef ?? w.payoutRef, adminNote: d.note ?? w.adminNote, updatedAt: new Date() }).where(eq(schema.withdrawals.id, w.id));
    }
    await audit(admin.id, `admin.withdrawal.${d.action}`, w.id, { payoutRef: d.payoutRef });
    return ok({ ok: true });
  }

  if (resource === "fraud") {
    const admin = await requireAdmin(req);
    const d = await body(req, z.object({ id: z.string(), action: z.enum(["confirm", "dismiss"]) }));
    const a = await db.query.fraudAlerts.findFirst({ where: eq(schema.fraudAlerts.id, d.id) });
    if (!a) throw notFound();
    await db.update(schema.fraudAlerts).set({ status: d.action === "confirm" ? "CONFIRMED" : "DISMISSED" }).where(eq(schema.fraudAlerts.id, d.id));
    // Confirmed fraud: void the user's held earnings and suspend them.
    if (d.action === "confirm" && a.userId) {
      const w = await ensureWallet(a.userId);
      const held = await db.select().from(schema.pendingEarnings).where(and(eq(schema.pendingEarnings.walletId, w.id), eq(schema.pendingEarnings.released, false), eq(schema.pendingEarnings.voided, false)));
      const total = held.reduce((x, h) => x + h.amount, 0);
      await db.transaction(async (tx) => {
        if (held.length) await tx.update(schema.pendingEarnings).set({ voided: true }).where(inArray(schema.pendingEarnings.id, held.map((h) => h.id)));
        await tx.update(schema.wallets).set({ pending: sql`greatest(${schema.wallets.pending} - ${total}, 0)` }).where(eq(schema.wallets.id, w.id));
        await tx.update(schema.users).set({ status: "SUSPENDED" }).where(eq(schema.users.id, a.userId!));
      });
    }
    await audit(admin.id, `admin.fraud.${d.action}`, d.id);
    return ok({ ok: true });
  }

  if (resource === "settings") {
    const admin = await requireAdmin(req, "ADMIN");
    const d = await body(req, z.record(z.string(), z.number().min(0).max(10_000_000)));
    for (const [k, v] of Object.entries(d)) if (k in DEFAULT_SETTINGS) await setSetting(k as keyof typeof DEFAULT_SETTINGS, v);
    await audit(admin.id, "admin.settings.update", null as unknown as string, d);
    return ok({ settings: await getSettings() });
  }

  if (resource === "demo") {
    const admin = await requireAdmin(req, "ADMIN");
    const d = await body(req, z.object({ action: z.enum(["load", "remove"]) }));
    const r = d.action === "load" ? await loadDemo() : await removeDemo();
    await audit(admin.id, `admin.demo.${d.action}`, undefined, r);
    return ok(r);
  }
  if (resource === "settle") {
    const admin = await requireAdmin(req, "ADMIN");
    const r = await runSettlement();
    await audit(admin.id, "admin.settle.run", undefined, r);
    return ok(r);
  }
  throw notFound();
});
