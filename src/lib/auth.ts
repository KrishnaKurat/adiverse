import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { forbidden, unauthorized } from "./http";

export type SessionUser = typeof schema.users.$inferSelect;
const COOKIE = "adv_session";
const secret = () => new TextEncoder().encode(process.env.JWT_SECRET!);

export async function issueToken(userId: string) {
  return new SignJWT({ sub: userId }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("30d").sign(secret());
}
export async function setSessionCookie(token: string) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30,
  });
}
export async function clearSession() { (await cookies()).delete(COOKIE); }

/** Reads the session from the cookie (web) or a Bearer token (mobile apps). */
export async function getUser(req?: Request): Promise<SessionUser | null> {
  let token = req?.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const u = await db.query.users.findFirst({ where: eq(schema.users.id, String(payload.sub)) });
    if (!u || u.status !== "ACTIVE") return null;
    return u;
  } catch { return null; }
}
export async function requireUser(req?: Request) {
  const u = await getUser(req);
  if (!u) throw unauthorized();
  return u;
}
const rank = { NONE: 0, MODERATOR: 1, ADMIN: 2, SUPERADMIN: 3 } as const;
export async function requireAdmin(req: Request, min: keyof typeof rank = "MODERATOR") {
  const u = await requireUser(req);
  if (rank[u.adminRole] < rank[min]) throw forbidden("This needs " + min.toLowerCase() + " access.");
  return u;
}
export function publicUser(u: SessionUser) {
  const { passwordHash: _p, ...rest } = u;
  return rest;
}
/** Emails in ADMIN_EMAILS (comma-separated) become super admins when they sign up or sign in. */
export async function bootstrapAdmin(u: SessionUser) {
  const list = (process.env.ADMIN_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (u.adminRole === "NONE" && list.includes(u.email)) {
    await db.update(schema.users).set({ adminRole: "SUPERADMIN" }).where(eq(schema.users.id, u.id));
    return { ...u, adminRole: "SUPERADMIN" as const };
  }
  return u;
}
export async function audit(actorId: string | null, action: string, target?: string, meta?: unknown) {
  await db.insert(schema.auditLogs).values({ actorId, action, target, meta: meta as object });
}
