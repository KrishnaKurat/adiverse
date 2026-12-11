import { z } from "zod";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, body, ok, bad, clientIp, randomCode } from "@/lib/http";
import { issueToken, setSessionCookie, publicUser, audit, bootstrapAdmin } from "@/lib/auth";
import { rateLimit } from "@/lib/redis";
import { ensureWallet } from "@/lib/wallet";
import { findCity } from "@/lib/geo";
import { CATEGORIES } from "@/lib/config";

const Input = z.object({
  name: z.string().trim().min(2).max(60),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, "use at least 8 characters").max(100),
  role: z.enum(["viewer", "creator", "business"]),
  city: z.string().trim().max(60).optional(),
  referralCode: z.string().trim().toUpperCase().optional(),
  businessName: z.string().trim().max(80).optional(),
  businessCategory: z.enum(CATEGORIES as [string, ...string[]]).optional(),
  acceptTerms: z.literal(true, { message: "please accept the terms and privacy policy" }),
});

export const POST = route(async (req) => {
  await rateLimit(`register:${clientIp(req)}`, 10, 3600);
  const d = await body(req, Input);
  if (await db.query.users.findFirst({ where: eq(schema.users.email, d.email) })) throw bad("An account with this email already exists.");
  if (d.role === "business" && !d.businessName) throw bad("Business name is required.");

  let handle = d.name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 16) || "user";
  if (await db.query.users.findFirst({ where: eq(schema.users.handle, handle) })) handle = `${handle}${Math.floor(1000 + Math.random() * 9000)}`;
  const ref = d.referralCode ? await db.query.users.findFirst({ where: eq(schema.users.referralCode, d.referralCode) }) : null;
  const city = findCity(d.city);

  const user = await db.transaction(async (tx) => {
    const [u] = await tx.insert(schema.users).values({
      name: d.name, email: d.email, passwordHash: await bcrypt.hash(d.password, 11), handle,
      isCreator: d.role === "creator", isAdvertiser: d.role === "business", referralCode: randomCode(7), referredById: ref?.id ?? null,
      city: city?.name ?? d.city ?? null, state: city?.state ?? null, lat: city?.lat ?? null, lng: city?.lng ?? null,
      defaultVerse: city ? "LOCAL" : "INDIA",
    }).returning();
    if (d.role === "business") await tx.insert(schema.businesses).values({
      userId: u.id, name: d.businessName!, category: d.businessCategory ?? "general",
      city: u.city, state: u.state, lat: u.lat, lng: u.lng,
    });
    await ensureWallet(u.id, tx);
    return u;
  });
  await audit(user.id, "user.registered", user.id, { role: d.role, referredBy: ref?.id });
  const token = await issueToken(user.id);
  await setSessionCookie(token);
  return ok({ user: publicUser(await bootstrapAdmin(user)), token }, 201);
});
