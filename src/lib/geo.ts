import { CITIES } from "./config";

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371, toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat), dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Nearest known city to a coordinate (within 60 km), used to fill city/state from GPS. */
export function reverseCity(lat: number, lng: number) {
  let best: (typeof CITIES)[number] | null = null, bestD = Infinity;
  for (const c of CITIES) {
    const d = distanceKm(lat, lng, c.lat, c.lng);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best && bestD <= 60 ? best : null;
}
export function findCity(name?: string | null) {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  return CITIES.find((c) => c.name.toLowerCase() === n) ?? null;
}

export const VERSE_ORDER = ["LOCAL", "CITY", "STATE", "INDIA", "GLOBAL"] as const;
export type VerseT = (typeof VERSE_ORDER)[number];
export const verseRank = (v: VerseT) => VERSE_ORDER.indexOf(v);
