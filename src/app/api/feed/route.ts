import { route, ok } from "@/lib/http";
import { getUser } from "@/lib/auth";
import { buildFeed, decorateForViewer, type Tab, type Viewer } from "@/lib/feed";
import { reverseCity, VERSE_ORDER, type VerseT } from "@/lib/geo";
import { db, schema } from "@/db";
import { eq, sql } from "drizzle-orm";

const TABS: Tab[] = ["foryou", "trending", "offers", "startups", "products", "services", "discover"];

export const GET = route(async (req) => {
  const url = new URL(req.url);
  const u = await getUser(req);
  const verse = (VERSE_ORDER as readonly string[]).includes(url.searchParams.get("verse") ?? "") ? (url.searchParams.get("verse") as VerseT) : (u?.defaultVerse ?? "INDIA");
  const tab = (TABS as string[]).includes(url.searchParams.get("tab") ?? "") ? (url.searchParams.get("tab") as Tab) : "foryou";
  const exclude = (url.searchParams.get("exclude") ?? "").split(",").filter(Boolean).slice(0, 300);

  const qLat = parseFloat(url.searchParams.get("lat") ?? ""), qLng = parseFloat(url.searchParams.get("lng") ?? "");
  const viewer: Viewer = u ? { ...u } : { country: "IN", localRadiusKm: 10 };
  if (!isNaN(qLat) && !isNaN(qLng)) {
    viewer.lat = qLat; viewer.lng = qLng;
    const c = reverseCity(qLat, qLng);
    if (c) { viewer.city = c.name; viewer.state = c.state; }
  }
  const statesParam = url.searchParams.get("states");
  if (statesParam) viewer.verseStates = statesParam.split(",").filter(Boolean);
  if (u) void db.update(schema.users).set({ lastActiveAt: sql`now()` }).where(eq(schema.users.id, u.id));

  const { items, candidates } = await buildFeed(viewer, { verse, tab, exclude, limit: 8 });
  return ok({ verse, tab, items: await decorateForViewer(items, u?.id), hasMore: candidates > items.length, location: { city: viewer.city ?? null, state: viewer.state ?? null } });
});
