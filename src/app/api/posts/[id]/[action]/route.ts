import { z } from "zod";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok, body, bad, notFound, fingerprint } from "@/lib/http";
import { getUser, requireUser } from "@/lib/auth";
import { rateLimit } from "@/lib/redis";
import { recordEvent } from "@/lib/events";
import { randomCode } from "@/lib/http";

const P = schema.posts;

async function livePost(id: string) {
  const p = await db.query.posts.findFirst({ where: eq(P.id, id) });
  if (!p || p.status !== "PUBLISHED") throw notFound("This post isn't available.");
  return p;
}

export const GET = route(async (req, { params }) => {
  const { id, action } = await params;
  if (action !== "comments") throw notFound();
  const rows = await db.select({ id: schema.comments.id, text: schema.comments.text, createdAt: schema.comments.createdAt, user: { name: schema.users.name, handle: schema.users.handle, avatarUrl: schema.users.avatarUrl } })
    .from(schema.comments).innerJoin(schema.users, eq(schema.comments.userId, schema.users.id))
    .where(and(eq(schema.comments.postId, id), eq(schema.comments.hidden, false))).orderBy(desc(schema.comments.createdAt)).limit(100);
  return ok({ comments: rows });
});

export const POST = route(async (req, { params }) => {
  const { id, action } = await params;
  const fp = fingerprint(req);

  if (action === "event") {
    const u = await getUser(req);
    await rateLimit(`ev:${fp.deviceHash}`, 400, 600);
    const d = await body(req, z.object({ type: z.enum(["IMPRESSION", "VIEW", "COMPLETE", "CLICK", "SHARE"]), watchMs: z.number().min(0).optional() }));
    const r = await recordEvent({ type: d.type, postId: id, userId: u?.id, watchMs: d.watchMs, accountCreatedAt: u?.createdAt, ...fp });
    return ok(r);
  }

  const u = await requireUser(req);
  await rateLimit(`act:${u.id}`, 120, 60);

  if (action === "like" || action === "save") {
    const p = await livePost(id);
    const T = action === "like" ? schema.likes : schema.saves;
    const col = action === "like" ? P.likeCount : P.saveCount;
    const key = action === "like" ? "likeCount" : "saveCount";
    const existing = await db.select().from(T).where(and(eq(T.userId, u.id), eq(T.postId, p.id)));
    const self = p.authorId === u.id;
    if (existing.length) {
      await db.delete(T).where(and(eq(T.userId, u.id), eq(T.postId, p.id)));
      if (!self) await db.update(P).set({ [key]: sql`greatest(${col} - 1, 0)` }).where(eq(P.id, p.id));
      return ok({ active: false });
    }
    await db.insert(T).values({ userId: u.id, postId: p.id }).onConflictDoNothing();
    if (!self) await db.update(P).set({ [key]: sql`${col} + 1` }).where(eq(P.id, p.id)); // self-likes never boost ranking
    return ok({ active: true });
  }

  if (action === "comments") {
    const p = await livePost(id);
    await rateLimit(`cmt:${u.id}`, 20, 300);
    const d = await body(req, z.object({ text: z.string().trim().min(1).max(500) }));
    const [c] = await db.insert(schema.comments).values({ postId: p.id, userId: u.id, text: d.text }).returning();
    await db.update(P).set({ commentCount: sql`${P.commentCount} + 1` }).where(eq(P.id, p.id));
    return ok({ comment: { ...c, user: { name: u.name, handle: u.handle, avatarUrl: u.avatarUrl } } }, 201);
  }

  if (action === "report") {
    const p = await livePost(id);
    const d = await body(req, z.object({ reason: z.enum(["misleading", "scam", "inappropriate", "not_labelled_ad", "spam", "other"]), details: z.string().max(500).optional() }));
    await db.insert(schema.reports).values({ reporterId: u.id, postId: p.id, reason: d.reason, details: d.details ?? "" });
    return ok({ ok: true }, 201);
  }

  if (action === "claim") {
    const p = await livePost(id);
    if (!p.campaignId || !p.isSponsored) throw bad("This post has no deal to claim.");
    const c = (await db.query.campaigns.findFirst({ where: eq(schema.campaigns.id, p.campaignId) }))!;
    if (c.status !== "ACTIVE" || c.endAt < new Date()) throw bad("This deal has ended.");
    if (c.advertiserId === u.id) throw bad("You can't claim your own deal.");
    const existing = await db.query.claims.findFirst({ where: and(eq(schema.claims.userId, u.id), eq(schema.claims.campaignId, c.id)) });
    if (existing) return ok({ code: existing.code, claim: existing });
    let code = randomCode(8);
    while (await db.query.claims.findFirst({ where: eq(schema.claims.code, code) })) code = randomCode(8);
    const [claim] = await db.insert(schema.claims).values({ code, userId: u.id, campaignId: c.id, postId: p.id }).returning();
    await db.insert(schema.events).values({ type: "CLAIM", postId: p.id, campaignId: c.id, userId: u.id, ...fp });
    await db.update(P).set({ claimCount: sql`${P.claimCount} + 1` }).where(eq(P.id, p.id));
    return ok({ code, claim }, 201);
  }

  throw notFound();
});
