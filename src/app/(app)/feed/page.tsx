"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, useApp, VERSES, Rings, Icon } from "@/components/ui";
import { FeedSlide, type Item } from "@/components/FeedSlide";

const TABS = [["foryou", "For you"], ["trending", "Trending"], ["offers", "Offers"], ["startups", "Startups"], ["products", "Products"], ["services", "Services"], ["discover", "Discover"]] as const;

export default function Feed() {
  const { me, loading } = useApp();
  const [verse, setVerse] = useState<string | null>(null);
  const [tab, setTab] = useState("foryou");
  const [items, setItems] = useState<Item[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "more" | "end" | "error">("loading");
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const [geo, setGeo] = useState<{ lat: number; lng: number } | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const reqId = useRef(0);

  useEffect(() => {
    if (loading) return;
    let v: string | null = null;
    try { v = localStorage.getItem("adv_verse"); } catch {}
    setVerse(v ?? me?.user.defaultVerse ?? "INDIA");
    try { const g = localStorage.getItem("adv_geo"); if (g && !me?.user.lat) setGeo(JSON.parse(g)); } catch {}
  }, [loading, me]);

  const load = useCallback(async (reset: boolean) => {
    if (!verse) return;
    const my = ++reqId.current;
    setState(reset ? "loading" : "more");
    const exclude = reset ? [] : items.map((i) => i.id);
    const q = new URLSearchParams({ verse, tab, exclude: exclude.join(",") });
    if (geo) { q.set("lat", String(geo.lat)); q.set("lng", String(geo.lng)); }
    try {
      const r = await api(`/api/feed?${q}`);
      if (my !== reqId.current) return;
      setPlace(verse === "LOCAL" || verse === "CITY" ? r.location.city : verse === "STATE" ? r.location.state : null);
      setItems((prev) => (reset ? r.items : [...prev, ...r.items]));
      setState(r.items.length === 0 && !reset ? "end" : r.hasMore ? "ready" : "end");
      if (reset) { setActive(0); scroller.current?.scrollTo({ top: 0 }); }
    } catch { if (my === reqId.current) setState("error"); }
  }, [verse, tab, geo, items]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(true); }, [verse, tab, geo]);

  const onScroll = () => {
    const el = scroller.current; if (!el) return;
    const i = Math.round(el.scrollTop / el.clientHeight);
    if (i !== active) setActive(i);
    if (i >= items.length - 3 && state === "ready") load(false);
  };
  const pickVerse = (v: string) => { setVerse(v); try { localStorage.setItem("adv_verse", v); } catch {} };
  const locate = () => navigator.geolocation?.getCurrentPosition(
    (p) => {
      const g = { lat: p.coords.latitude, lng: p.coords.longitude };
      setGeo(g); try { localStorage.setItem("adv_geo", JSON.stringify(g)); } catch {}
      if (me) api("/api/me", { method: "PATCH", body: g }).catch(() => {});
    },
    () => alert("Location is off. You can set your city in Profile instead."),
  );
  const needsLocation = (verse === "LOCAL" || verse === "CITY") && !geo && !me?.user.lat && !me?.user.city;

  return (
    <div className="feed">
      <div className="feed-top">
        <div className="verse-bar" role="group" aria-label="Choose your Verse">
          {VERSES.map((v, i) => (
            <button key={v.id} aria-pressed={verse === v.id} onClick={() => pickVerse(v.id)}>
              {verse === v.id && <Rings size={16} active={Math.min(i, 2)} />}{v.label}{verse === v.id && place ? `: ${place}` : ""}
            </button>
          ))}
        </div>
        <div className="tab-bar" role="tablist" aria-label="Feed">
          {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
        </div>
      </div>

      <div className="feed-scroll" ref={scroller} onScroll={onScroll}>
        {needsLocation ? (
          <Center>
            <Rings size={72} />
            <h2>See what&apos;s around you</h2>
            <p>Turn on location to see deals and posts from businesses near you. Your exact location is never shown to anyone.</p>
            <button className="btn deal" onClick={locate}><Icon name="pin" size={18} />Use my location</button>
            <button className="btn ghost" style={{ color: "#fff" }} onClick={() => pickVerse("INDIA")}>Browse all of India</button>
          </Center>
        ) : state === "loading" ? (
          <Center><Rings size={56} spin /><p>Tuning into your {VERSES.find((v) => v.id === verse)?.long ?? "Verse"}…</p></Center>
        ) : state === "error" ? (
          <Center><h2>Couldn&apos;t load the feed</h2><p>Check your connection and try again.</p><button className="btn" onClick={() => load(true)}>Try again</button></Center>
        ) : items.length === 0 ? (
          <Center>
            <Rings size={72} active={2} />
            <h2>{verse === "LOCAL" ? "Nothing nearby yet" : "Nothing here yet"}</h2>
            <p>{verse === "LOCAL" ? "This Verse is just getting started near you. Widen your view, or be the first business to show up here." : "Try another Verse or tab."}</p>
            <div className="row wrap" style={{ justifyContent: "center" }}>
              {verse !== "INDIA" && <button className="btn" onClick={() => pickVerse("INDIA")}>Switch to India</button>}
              <a className="btn ghost" style={{ color: "#fff" }} href={me?.user.isAdvertiser ? "/business/new" : "/register"}>Advertise here</a>
            </div>
          </Center>
        ) : (
          <>
            {items.map((it, i) => (
              Math.abs(i - active) <= 2
                ? <FeedSlide key={it.id} item={it} active={i === active} muted={muted} setMuted={setMuted} />
                : <section key={it.id} className="slide" aria-hidden="true" />
            ))}
            {state === "end" && (
              <Center>
                <Rings size={56} active={1} />
                <h2>You&apos;re all caught up</h2>
                <p>You&apos;ve seen everything in this Verse for now.</p>
                <div className="row wrap" style={{ justifyContent: "center" }}>
                  <button className="btn" onClick={() => load(true)}>Refresh</button>
                  {verse !== "GLOBAL" && <button className="btn ghost" style={{ color: "#fff" }} onClick={() => pickVerse(VERSES[Math.min(4, VERSES.findIndex((v) => v.id === verse) + 1)].id)}>Widen my Verse</button>}
                </div>
              </Center>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return (
    <section className="slide">
      <div style={{ textAlign: "center", maxWidth: 360, padding: 24, display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
        {children}
      </div>
    </section>
  );
}
