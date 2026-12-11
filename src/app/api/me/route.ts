import { z } from "zod";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, body, ok, bad } from "@/lib/http";
import { requireUser, getUser, publicUser, clearSession, audit } from "@/lib/auth";
import { ensureWallet } from "@/lib/wallet";
import { findCity, reverseCity } from "@/lib/geo";
import { CATEGORIES, INDIAN_STATES } from "@/lib/config";

export const GET = route(async (req) => {
  const u = await getUser(req);
  if (!u) return ok({ user: null });
  const business = await db.query.businesses.findFirst({ where: eq(schema.businesses.userId, u.id) });
  const w = await ensureWallet(u.id);
  const [{ n: followers }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.follows).where(eq(schema.follows.followingId, u.id));
  const [{ n: referrals }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.users).where(eq(schema.users.referredById, u.id));
  return ok({ user: publicUser(u), business, wallet: { balance: w.balance, pending: w.pending }, followers, referrals });
});

const Patch = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  handle: z.string().trim().toLowerCase().regex(/^[a-z0-9_.]{3,24}$/, "3–24 letters, numbers, _ or .").optional(),
  bio: z.string().max(200).optional(),
  city: z.string().trim().max(60).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  localRadiusKm: z.number().int().min(1).max(50).optional(),
  defaultVerse: z.enum(["LOCAL", "CITY", "STATE", "INDIA", "GLOBAL"]).optional(),
  verseStates: z.array(z.enum(INDIAN_STATES as [string, ...string[]])).max(10).optional(),
  interests: z.array(z.enum(CATEGORIES as [string, ...string[]])).max(10).optional(),
  language: z.string().max(5).optional(),
  birthYear: z.number().int().min(1920).max(new Date().getFullYear() - 13, "you must be 13 or older").optional(),
  personalizedAds: z.boolean().optional(),
  becomeCreator: z.boolean().optional(),
  business: z.object({
    name: z.string().trim().min(2).max(80), category: z.enum(CATEGORIES as [string, ...string[]]),
    website: z.string().url().optional().or(z.literal("")), whatsapp: z.string().regex(/^\+?\d{10,13}$/, "enter a valid phone number").optional().or(z.literal("")),
    address: z.string().max(200).optional(), gstin: z.string().regex(/^[0-9A-Z]{15}$/, "GSTIN is 15 characters").optional().or(z.literal("")),
  }).optional(),
});

export const PATCH = route(async (req) => {
  const u = await requireUser(req);
  const d = await body(req, Patch);
  const patch: Partial<typeof schema.users.$inferInsert> = {};
  for (const k of ["name", "bio", "localRadiusKm", "defaultVerse", "verseStates", "interests", "language", "birthYear", "personalizedAds"] as const)
    if (d[k] !== undefined) (patch as Record<string, unknown>)[k] = d[k];
  if (d.handle && d.handle !== u.handle) {
    if (await db.query.users.findFirst({ where: eq(schema.users.handle, d.handle) })) throw bad("That handle is taken.");
    patch.handle = d.handle;
  }
  if (d.lat != null && d.lng != null) {
    patch.lat = d.lat; patch.lng = d.lng;
    const c = reverseCity(d.lat, d.lng);
    if (c) { patch.city = c.name; patch.state = c.state; }
  } else if (d.city) {
    const c = findCity(d.city);
    patch.city = c?.name ?? d.city; patch.state = c?.state ?? u.state;
    if (c) { patch.lat = c.lat; patch.lng = c.lng; }
  }
  if (d.becomeCreator) patch.isCreator = true;
  if (d.business) {
    patch.isAdvertiser = true;
    const b = { ...d.business, website: d.business.website || null, whatsapp: d.business.whatsapp || null, gstin: d.business.gstin || null };
    await db.insert(schema.businesses).values({ userId: u.id, ...b, city: patch.city ?? u.city, state: patch.state ?? u.state, lat: patch.lat ?? u.lat, lng: patch.lng ?? u.lng })
      .onConflictDoUpdate({ target: schema.businesses.userId, set: b });
  }
  const [n] = Object.keys(patch).length ? await db.update(schema.users).set(patch).where(eq(schema.users.id, u.id)).returning() : [u];
  return ok({ user: publicUser(n) });
});

/** Account deletion: removes personal data and content, keeps anonymised financial records required for tax/audit. */
export const DELETE = route(async (req) => {
  const u = await requireUser(req);
  const d = await body(req, z.object({ password: z.string() }));
  if (!(await bcrypt.compare(d.password, u.passwordHash))) throw bad("Password is incorrect.");
  const w = await ensureWallet(u.id);
  if (w.balance > 0 || w.pending > 0) throw bad("Withdraw your wallet balance before deleting your account.");
  await db.transaction(async (tx) => {
    await tx.delete(schema.posts).where(eq(schema.posts.authorId, u.id));
    await tx.delete(schema.businesses).where(eq(schema.businesses.userId, u.id));
    await tx.update(schema.users).set({
      status: "DELETED", deletedAt: new Date(), name: "Deleted user", email: `deleted+${u.id}@adiverse.invalid`, phone: null,
      handle: `deleted_${u.id.slice(0, 10)}`, bio: "", avatarUrl: null, lat: null, lng: null, city: null, state: null, interests: [], birthYear: null,
      passwordHash: "!",
    }).where(eq(schema.users.id, u.id));
  });
  await audit(u.id, "user.deleted", u.id);
  await clearSession();
  return ok({ ok: true });
});
