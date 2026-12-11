import { NextResponse } from "next/server";
import { ZodError, type ZodSchema } from "zod";
import { createHash } from "crypto";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const bad = (m: string) => new HttpError(400, m);
export const unauthorized = (m = "Please sign in to continue.") => new HttpError(401, m);
export const forbidden = (m = "You don't have access to this.") => new HttpError(403, m);
export const notFound = (m = "Not found.") => new HttpError(404, m);

export function ok(data: unknown, init?: number) {
  return NextResponse.json(data, { status: init ?? 200 });
}

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
export function route(fn: Handler): Handler {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof ZodError) {
        const first = e.issues[0];
        return NextResponse.json({ error: `${first.path.join(".") || "input"}: ${first.message}` }, { status: 400 });
      }
      console.error(e);
      return NextResponse.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
    }
  };
}

export async function body<T>(req: Request, schema: ZodSchema<T>): Promise<T> {
  let json: unknown;
  try { json = await req.json(); } catch { throw bad("Request body must be JSON."); }
  return schema.parse(json);
}

const salt = () => process.env.JWT_SECRET ?? "salt";
export function hash(v: string) { return createHash("sha256").update(salt() + v).digest("hex").slice(0, 32); }
export function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "local").trim();
}
export function fingerprint(req: Request) {
  const device = req.headers.get("x-device-id") ?? req.headers.get("user-agent") ?? "unknown";
  return { ipHash: hash(clientIp(req)), deviceHash: hash(device) };
}
export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

import { randomInt } from "crypto";
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function randomCode(len = 7) { let s = ""; for (let i = 0; i < len; i++) s += ALPHA[randomInt(ALPHA.length)]; return s; }
