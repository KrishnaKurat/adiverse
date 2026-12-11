import Redis from "ioredis";
import { HttpError } from "./http";

const g = globalThis as unknown as { __redis?: Redis | null };
function client(): Redis | null {
  if (g.__redis !== undefined) return g.__redis;
  if (!process.env.REDIS_URL) return (g.__redis = null);
  const r = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1, lazyConnect: false, enableOfflineQueue: false });
  r.on("error", () => {});
  return (g.__redis = r);
}

// In-memory fallback so the app still runs (with weaker limits) if Redis is down.
const mem = new Map<string, { n: number; exp: number }>();

/** Fixed-window rate limit. Throws 429 when exceeded. */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  const r = client();
  let n: number;
  try {
    if (!r || r.status !== "ready") throw new Error("no redis");
    const k = `rl:${key}`;
    n = await r.incr(k);
    if (n === 1) await r.expire(k, windowSec);
  } catch {
    const now = Date.now();
    const cur = mem.get(key);
    if (!cur || cur.exp < now) { mem.set(key, { n: 1, exp: now + windowSec * 1000 }); n = 1; }
    else n = ++cur.n;
  }
  if (n > limit) throw new HttpError(429, "Too many requests. Please slow down and try again shortly.");
  return n;
}
