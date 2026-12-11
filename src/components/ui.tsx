"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

// ---------- API ----------
export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
let deviceId = "";
function device() {
  if (deviceId) return deviceId;
  try { deviceId = localStorage.getItem("adv_device") ?? ""; if (!deviceId) { deviceId = crypto.randomUUID(); localStorage.setItem("adv_device", deviceId); } }
  catch { deviceId = "web"; }
  return deviceId;
}
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body || opts.form ? "POST" : "GET"),
    headers: { ...(opts.form ? {} : { "Content-Type": "application/json" }), "x-device-id": device() },
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : {};
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Something went wrong.");
  return data as T;
}

// ---------- formatting ----------
export const inr = (paise: number, decimals = false) =>
  "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: decimals ? 2 : paise % 100 ? 2 : 0 });
export const compact = (n: number) => n >= 1e7 ? (n / 1e7).toFixed(1) + "Cr" : n >= 1e5 ? (n / 1e5).toFixed(1) + "L" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);
export function ago(d: string | Date) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)}m`; if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`; return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
export const daysLeft = (d: string) => Math.max(0, Math.ceil((new Date(d).getTime() - Date.now()) / 864e5));
export const VERSES = [
  { id: "LOCAL", label: "Local", long: "LocalVerse" }, { id: "CITY", label: "City", long: "CityVerse" },
  { id: "STATE", label: "State", long: "StateVerse" }, { id: "INDIA", label: "India", long: "IndiaVerse" },
  { id: "GLOBAL", label: "Global", long: "GlobalVerse" },
] as const;
export const verseName = (v: string) => VERSES.find((x) => x.id === v)?.long ?? v;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/_/g, " ");

// ---------- session ----------
type Me = { user: any; business: any; wallet: { balance: number; pending: number }; followers: number; referrals: number } | null;
const MeCtx = createContext<{ me: Me; loading: boolean; refresh: () => Promise<void>; toast: (m: string, bad?: boolean) => void }>({ me: null, loading: true, refresh: async () => {}, toast: () => {} });
export function AppProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me>(null);
  const [loading, setLoading] = useState(true);
  const [t, setT] = useState<{ m: string; bad?: boolean; k: number } | null>(null);
  const refresh = useCallback(async () => {
    try { const r = await api("/api/me"); setMe(r.user ? r : null); } catch { setMe(null); } finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const toast = useCallback((m: string, bad?: boolean) => { const k = Date.now(); setT({ m, bad, k }); setTimeout(() => setT((x) => (x?.k === k ? null : x)), 3200); }, []);
  return <MeCtx.Provider value={{ me, loading, refresh, toast }}>{children}{t && <div role="status" className={`toast${t.bad ? " bad" : ""}`}>{t.m}</div>}</MeCtx.Provider>;
}
export const useApp = () => useContext(MeCtx);

/** Runs an async action, shows its error as a toast, returns success. */
export function useAction() {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try { await fn(); if (success) toast(success); return true; }
    catch (e) { toast(e instanceof Error ? e.message : "Something went wrong.", true); return false; }
    finally { setBusy(false); }
  }, [toast]);
  return { busy, run };
}

export function useLoad<T = any>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!path) return;
    try { setData(await api<T>(path)); setError(null); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load."); }
  }, [path]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, ...deps]);
  return { data, error, reload: load, setData };
}

// ---------- pieces ----------
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (<>
    <div className="scrim" onClick={onClose} />
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <div className="grab" />
      {title && <div className="row between" style={{ marginBottom: 14 }}><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button></div>}
      {children}
    </div>
  </>);
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return <div className="empty" aria-busy="true"><Rings size={56} spin /><p className="small" style={{ marginTop: 10 }}>{label}…</p></div>;
}
export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return <div className="empty"><h3>Couldn&apos;t load this</h3><p>{message}</p>{retry && <button className="btn ghost sm" style={{ marginTop: 14 }} onClick={retry}>Try again</button>}</div>;
}

/** The Adiverse mark: a pin at the centre of expanding verses. */
export function Rings({ size = 28, spin = false, active = 0 }: { size?: number; spin?: boolean; active?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={spin ? { animation: "spin 1.6s linear infinite" } : undefined}>
      <style>{"@keyframes spin{to{transform:rotate(360deg)}}"}</style>
      {[14.5, 10.5, 6.5].map((r, i) => (
        <circle key={r} cx="16" cy="16" r={r} fill="none" strokeWidth={i === 2 - active ? 2.6 : 2} stroke={i === 2 - active ? "#FFB627" : "currentColor"} opacity={i === 2 - active ? 1 : 0.55 + i * 0.15} strokeDasharray={spin && i === 0 ? "20 71" : undefined} />
      ))}
      <circle cx="16" cy="16" r="3" fill="#6D4AFF" />
    </svg>
  );
}
export function Wordmark({ href = "/" }: { href?: string }) {
  return <a href={href} className="wordmark"><Rings size={28} />adiverse</a>;
}

const PATHS: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  search: "M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zm9 16-4.3-4.3",
  plus: "M12 5v14M5 12h14",
  tag: "M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM7.5 7.5h.01",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0",
  heart: "M12 20s-7-4.4-9.2-8.6C1.2 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.2 1.8-2 3.3-3.2 5.4-3.2 3.6 0 5.4 3.7 3.8 6.9C19 15.6 12 20 12 20z",
  chat: "M4 5h16v11H8l-4 4z",
  bookmark: "M6 3h12v18l-6-4-6 4z",
  share: "M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 3v12M7 8l5-5 5 5",
  x: "M6 6l12 12M18 6 6 18",
  flag: "M5 21V4h11l-2 4 2 4H5",
  volume: "M4 9v6h4l5 4V5L8 9zm12 0a4 4 0 0 1 0 6",
  mute: "M4 9v6h4l5 4V5L8 9zm11 1 5 5m0-5-5 5",
  pin: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  wallet: "M3 7h18v13H3zM3 7l3-4h12l3 4M16 13.5h2",
  chart: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  shield: "M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z",
  spark: "M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3",
  briefcase: "M3 8h18v12H3zM8 8V5h8v3",
  check: "M5 12.5 10 17l9-10",
  play: "M7 4v16l13-8z",
  whatsapp: "M4 20l1.3-4A8 8 0 1 1 8 19.3zM9 9c0 3 3 6 6 6l1.5-1.5-2-1-1 1c-1 0-2.5-1.5-2.5-2.5l1-1-1-2z",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  cog: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.2-1.3L14.4 3h-4l-.4 2.5a7.6 7.6 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.2 1.3l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3z",
};
export function Icon({ name, size = 22, fill = false }: { name: keyof typeof PATHS | string; size?: number; fill?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}

export function Avatar({ name, url, size = 36 }: { name: string; url?: string | null; size?: number }) {
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return url
    ? <img src={url} alt="" width={size} height={size} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover" }} />
    : <span aria-hidden="true" style={{ width: size, height: size, borderRadius: "50%", flex: "none", display: "grid", placeItems: "center", background: `hsl(${hue} 70% 62%)`, color: "#16123a", fontWeight: 800, fontSize: size * 0.42, fontFamily: "var(--display)" }}>{name.charAt(0).toUpperCase()}</span>;
}

export function StatusBadge({ s }: { s: string }) {
  const map: Record<string, string> = { ACTIVE: "ok", APPROVED: "ok", PAID: "ok", PUBLISHED: "ok", REDEEMED: "ok", PENDING_REVIEW: "deal", PENDING: "deal", APPLIED: "deal", REQUESTED: "deal", PROCESSING: "deal", CLAIMED: "deal", PAUSED: "gray", DRAFT: "gray", COMPLETED: "gray", REJECTED: "bad", FAILED: "bad", REMOVED: "bad", SUSPENDED: "bad", OPEN: "deal" };
  const label: Record<string, string> = { PENDING_REVIEW: "In review", PENDING: "In review", APPLIED: "Applied", REQUESTED: "Requested", CLAIMED: "Claimed", PROCESSING: "Processing" };
  return <span className={`badge ${map[s] ?? "gray"}`}>{label[s] ?? cap(s)}</span>;
}

export function RequireLogin({ children, need }: { children: ReactNode; need?: "advertiser" | "creator" | "admin" }) {
  const { me, loading } = useApp();
  if (loading) return <Loading />;
  if (!me) return (
    <div className="page narrow"><div className="empty"><h3>Sign in to continue</h3><p>Create a free account — no followers needed.</p>
      <div className="row" style={{ justifyContent: "center", marginTop: 16 }}><a className="btn" href="/register">Create account</a><a className="btn ghost" href="/login">Sign in</a></div></div></div>
  );
  if (need === "admin" && me.user.adminRole === "NONE") return <div className="page narrow"><div className="empty"><h3>Admins only</h3><p>This area is for the Adiverse team.</p></div></div>;
  return <>{children}</>;
}

// ---------- uploads ----------
/** Uploads a file in ≤4 MB chunks (works under serverless limits). Returns the upload id. */
export async function uploadFile(file: Blob, type: string, onProgress?: (done: number) => void): Promise<string> {
  const init = await api<{ id: string; chunkSize: number; chunks: number }>("/api/uploads", { body: { type, size: file.size } });
  for (let n = 0; n < init.chunks; n++) {
    const part = file.slice(n * init.chunkSize, Math.min(file.size, (n + 1) * init.chunkSize));
    let tries = 0;
    for (;;) {
      const res = await fetch(`/api/uploads/${init.id}/${n}`, { method: "PUT", body: part, headers: { "Content-Type": "application/octet-stream", "x-device-id": device() } });
      if (res.ok) break;
      if (++tries >= 3 || res.status < 500) { const j = await res.json().catch(() => ({})); throw new ApiError(res.status, j.error ?? "Upload failed. Check your connection and try again."); }
      await new Promise((r) => setTimeout(r, 800 * tries));
    }
    onProgress?.((n + 1) / init.chunks);
  }
  return init.id;
}

/** Grabs a cover frame (JPEG) and duration from a local video file in the browser. */
export function videoCover(file: File): Promise<{ thumb: Blob | null; duration: number }> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    const done = (thumb: Blob | null) => { URL.revokeObjectURL(url); resolve({ thumb, duration: isFinite(v.duration) ? v.duration : 0 }); };
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
    v.onseeked = () => {
      const w = Math.min(540, v.videoWidth || 540), h = Math.round((w / (v.videoWidth || 9)) * (v.videoHeight || 16));
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      try { c.getContext("2d")!.drawImage(v, 0, 0, w, h); c.toBlob((b) => done(b), "image/jpeg", 0.8); } catch { done(null); }
    };
    v.onerror = () => done(null);
    setTimeout(() => done(null), 15000);
  });
}
