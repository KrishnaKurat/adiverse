import { z } from "zod";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, body, ok, unauthorized, clientIp, forbidden } from "@/lib/http";
import { issueToken, setSessionCookie, publicUser, bootstrapAdmin } from "@/lib/auth";
import { rateLimit } from "@/lib/redis";

const Input = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) });

export const POST = route(async (req) => {
  const d = await body(req, Input);
  await rateLimit(`login:${clientIp(req)}`, 20, 900);
  await rateLimit(`login:${d.email}`, 8, 900);
  const u = await db.query.users.findFirst({ where: eq(schema.users.email, d.email) });
  if (!u || !(await bcrypt.compare(d.password, u.passwordHash))) throw unauthorized("That email and password don't match.");
  if (u.status === "SUSPENDED") throw forbidden("This account is suspended. Contact support@adiverse.app.");
  if (u.status === "DELETED") throw unauthorized("That email and password don't match.");
  await db.update(schema.users).set({ lastActiveAt: sql`now()` }).where(eq(schema.users.id, u.id));
  const token = await issueToken(u.id);
  await setSessionCookie(token);
  return ok({ user: publicUser(await bootstrapAdmin(u)), token });
});
