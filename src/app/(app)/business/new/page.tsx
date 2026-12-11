"use client";
import { useEffect, useRef, useState } from "react";
import { api, useApp, useAction, RequireLogin, Icon, Rings, VERSES, inr, cap } from "@/components/ui";
import { MapPicker } from "@/components/MapPicker";

export default function NewCampaign() { return <RequireLogin><Wizard /></RequireLogin>; }

type F = {
  title: string; objective: string; category: string; offerTitle: string; offerDetails: string; ctaType: string; ctaUrl: string; whatsapp: string;
  scope: string; maxScope: string; allowExpansion: boolean; centerLat: number; centerLng: number; radiusKm: number; cities: string[]; states: string[];
  ageMin: string; ageMax: string; mediaBudget: number; creatorBudget: number; rewardBudget: number; rewardPerRedeem: number;
  openToCreators: boolean; brief: string; creatorModel: string; creatorRate: number; days: number; dailyCap: string;
};
const STEPS = ["Plan", "Your ad", "Where", "Budget", "Review"];

function Wizard() {
  const { me } = useApp();
  const b = me!.business;
  const [step, setStep] = useState(0);
  const [meta, setMeta] = useState<any>(null);
  const [prompt, setPrompt] = useState("");
  const [ai, setAi] = useState<any>(null);
  const [est, setEst] = useState<any>(null);
  const { busy, run } = useAction();
  const [f, setF] = useState<F>({
    title: "", objective: "FOOT_TRAFFIC", category: b?.category ?? "general", offerTitle: "", offerDetails: "", ctaType: "CLAIM_DEAL", ctaUrl: b?.website ?? "", whatsapp: b?.whatsapp ?? "",
    scope: "LOCAL", maxScope: "CITY", allowExpansion: true, centerLat: b?.lat ?? me!.user.lat ?? 22.7196, centerLng: b?.lng ?? me!.user.lng ?? 75.8577, radiusKm: 5,
    cities: [], states: [], ageMin: "", ageMax: "", mediaBudget: 3000, creatorBudget: 1000, rewardBudget: 1000, rewardPerRedeem: 25,
    openToCreators: true, brief: "", creatorModel: "CPM", creatorRate: 60, days: 7, dailyCap: "",
  });
  const set = <K extends keyof F>(k: K, v: F[K]) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => { api("/api/meta").then(setMeta).catch(() => {}); }, []);

  const body = () => ({
    ...f, ageMin: f.ageMin ? Number(f.ageMin) : undefined, ageMax: f.ageMax ? Number(f.ageMax) : undefined, dailyCap: f.dailyCap ? Number(f.dailyCap) : undefined,
    creatorBudget: f.openToCreators ? f.creatorBudget : 0, rewardPerRedeem: f.rewardBudget > 0 ? f.rewardPerRedeem : 0,
    maxScope: f.allowExpansion ? f.maxScope : f.scope, title: f.title || "My campaign", ctaUrl: f.ctaUrl || "", whatsapp: f.whatsapp || "",
  });

  // live estimate on the budget & review steps
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (step < 2) return;
    clearTimeout(t.current);
    t.current = setTimeout(() => api("/api/campaigns/estimate", { body: body() }).then((r) => setEst(r.estimate)).catch(() => setEst(null)), 400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, step]);

  const plan = () => run(async () => {
    const r = await api("/api/ai/plan", { body: { prompt } });
    const p = r.plan;
    setF((x) => ({ ...x, ...p, centerLat: p.centerLat ?? x.centerLat, centerLng: p.centerLng ?? x.centerLng, maxScope: p.maxScope ?? x.maxScope, offerDetails: x.offerDetails || "Show your Adiverse code at the counter.", brief: p.openToCreators ? `Make a short, honest video about ${b?.name ?? "our business"}. Show the place and the offer: ${p.offerTitle || "our product"}.` : "" }));
    setAi(r); setStep(1);
  });
  const total = f.mediaBudget + (f.openToCreators ? f.creatorBudget : 0) + f.rewardBudget;
  const launch = (submit: boolean) => run(async () => {
    const r = await api("/api/campaigns", { body: { ...body(), submit } });
    location.href = `/business/${r.campaign.id}?new=1`;
  });
  const enough = me!.wallet.balance >= total * 100;
  const fee = meta?.economics;

  return (
    <main className="page narrow">
      <div className="steps" aria-label={`Step ${step + 1} of ${STEPS.length}`}>{STEPS.map((s, i) => <i key={s} className={i <= step ? "on" : ""} />)}</div>

      {step === 0 && (
        <div className="stack-lg">
          <div><h1>What do you want to promote?</h1><p className="muted" style={{ marginTop: 8 }}>Describe it like you&apos;d tell a friend. Include your budget and how far away your customers are.</p></div>
          <textarea className="input" style={{ minHeight: 130, fontSize: 17 }} value={prompt} onChange={(e) => setPrompt(e.target.value)}
            placeholder="I've opened a new cafe in Indore. My budget is ₹5,000. I want to attract customers within 5 km." />
          <div className="choice">
            {["New cafe in Indore, ₹5,000, customers within 5 km", "Clothing sale in Mumbai, Delhi and Bengaluru, ₹50,000", "Launching our app across India, ₹1 lakh"].map((x) =>
              <button key={x} className="chip" onClick={() => setPrompt(x)}>{x}</button>)}
          </div>
          <button className="btn block deal" disabled={busy || prompt.trim().length < 10} onClick={plan}><Icon name="spark" size={18} />{busy ? "Planning…" : "Plan my campaign"}</button>
          <button className="btn ghost block" onClick={() => setStep(1)}>I&apos;ll set it up myself</button>
        </div>
      )}

      {step === 1 && (
        <div className="stack-lg">
          {ai && (
            <div className="panel stack" style={{ background: "var(--violet-wash)", border: 0 }}>
              <div className="row"><Rings size={22} /><b>Here&apos;s the plan. Change anything below.</b></div>
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{ai.reasoning.map((r: string) => <li key={r}>{r}</li>)}</ul>
            </div>
          )}
          <h2>Your ad</h2>
          <label className="field"><span>Campaign name</span><input className="input" value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Free cookie week" /><small>Only you see this.</small></label>
          <label className="field"><span>Goal</span>
            <div className="choice">{[["FOOT_TRAFFIC", "Walk-in customers"], ["TRAFFIC", "Website or app visits"], ["CONVERSIONS", "Online sales"], ["AWARENESS", "Get known"]].map(([k, l]) => <button key={k} className="chip" aria-pressed={f.objective === k} onClick={() => set("objective", k)}>{l}</button>)}</div></label>
          <label className="field"><span>Category</span><select className="input" value={f.category} onChange={(e) => set("category", e.target.value)}>{meta?.categories.map((c: string) => <option key={c} value={c}>{cap(c)}</option>)}</select></label>
          <label className="field"><span>Button on your ad</span>
            <div className="choice">{[["CLAIM_DEAL", "Claim deal"], ["WHATSAPP", "WhatsApp"], ["SHOP", "Shop now"], ["WEBSITE", "Visit website"]].map(([k, l]) => <button key={k} className="chip" aria-pressed={f.ctaType === k} onClick={() => set("ctaType", k)}>{l}</button>)}</div></label>
          {f.ctaType === "CLAIM_DEAL" && (<>
            <label className="field"><span>The deal</span><input className="input" value={f.offerTitle} onChange={(e) => set("offerTitle", e.target.value)} placeholder="Free cookie with any coffee" maxLength={80} /></label>
            <label className="field"><span>Terms</span><textarea className="input" value={f.offerDetails} onChange={(e) => set("offerDetails", e.target.value)} placeholder="One per person. Valid till Sunday." /><small>Customers get a code. You type it in your dashboard when they visit, so you only pay cashback for real customers.</small></label>
          </>)}
          {f.ctaType === "WHATSAPP" && <label className="field"><span>WhatsApp number</span><input className="input" inputMode="tel" value={f.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} placeholder="+919876543210" /></label>}
          {(f.ctaType === "SHOP" || f.ctaType === "WEBSITE") && <label className="field"><span>Link</span><input className="input" type="url" value={f.ctaUrl} onChange={(e) => set("ctaUrl", e.target.value)} placeholder="https://" /></label>}
          {f.ctaType !== "CLAIM_DEAL" && <label className="field"><span>Headline (optional)</span><input className="input" value={f.offerTitle} onChange={(e) => set("offerTitle", e.target.value)} placeholder="New collection, 20% off" maxLength={80} /></label>}
          <Nav back={() => setStep(0)} next={() => setStep(2)} />
        </div>
      )}

      {step === 2 && (
        <div className="stack-lg">
          <h2>Where should it show?</h2>
          <div className="choice">{VERSES.map((v) => <button key={v.id} className="chip" aria-pressed={f.scope === v.id} onClick={() => set("scope", v.id)}>{v.long}</button>)}</div>
          {f.scope === "LOCAL" && (<>
            <MapPicker lat={f.centerLat} lng={f.centerLng} radiusKm={f.radiusKm} onChange={(a, b2) => setF((x) => ({ ...x, centerLat: a, centerLng: b2 }))} />
            <label className="field"><span>Radius: {f.radiusKm} km</span><input type="range" min={1} max={50} value={f.radiusKm} onChange={(e) => set("radiusKm", Number(e.target.value))} style={{ width: "100%" }} /><small>Tap the map or drag the pin to your shop.</small></label>
          </>)}
          {f.scope === "CITY" && <div className="choice">{meta?.cities.map((c: any) => <button key={c.name} className="chip" aria-pressed={f.cities.includes(c.name)} onClick={() => set("cities", f.cities.includes(c.name) ? f.cities.filter((x) => x !== c.name) : [...f.cities, c.name])}>{c.name}</button>)}</div>}
          {f.scope === "STATE" && <div className="choice">{meta?.states.map((s: string) => <button key={s} className="chip" aria-pressed={f.states.includes(s)} onClick={() => set("states", f.states.includes(s) ? f.states.filter((x) => x !== s) : [...f.states, s])}>{s}</button>)}</div>}
          {f.scope === "INDIA" && <p className="notice">Everyone in India who matches your other settings.</p>}
          {f.scope === "GLOBAL" && <p className="notice">Everyone, everywhere. Best for online products that ship worldwide.</p>}
          {f.scope !== "GLOBAL" && (
            <div className="panel stack">
              <label className="switch"><span><b>Grow if people love it</b><br /><span className="small muted">If your ad gets strong engagement, Adiverse shows it in the next Verse out, never beyond the limit you set.</span></span>
                <input type="checkbox" checked={f.allowExpansion} onChange={(e) => set("allowExpansion", e.target.checked)} /></label>
              {f.allowExpansion && <label className="field"><span>Furthest it can go</span>
                <div className="choice">{VERSES.filter((v, i) => i > VERSES.findIndex((x) => x.id === f.scope)).map((v) => <button key={v.id} className="chip" aria-pressed={f.maxScope === v.id} onClick={() => set("maxScope", v.id)}>{v.long}</button>)}</div></label>}
            </div>
          )}
          <details><summary className="small" style={{ cursor: "pointer", fontWeight: 600 }}>Age range (optional)</summary>
            <div className="row" style={{ marginTop: 10 }}><input className="input" inputMode="numeric" placeholder="Min age" value={f.ageMin} onChange={(e) => set("ageMin", e.target.value.replace(/\D/g, ""))} /><input className="input" inputMode="numeric" placeholder="Max age" value={f.ageMax} onChange={(e) => set("ageMax", e.target.value.replace(/\D/g, ""))} /></div></details>
          <Estimate est={est} />
          <Nav back={() => setStep(1)} next={() => setStep(3)} />
        </div>
      )}

      {step === 3 && (
        <div className="stack-lg">
          <h2>Budget</h2>
          <label className="field"><span>Run for {f.days} days</span><input type="range" min={1} max={60} value={f.days} onChange={(e) => set("days", Number(e.target.value))} style={{ width: "100%" }} /></label>
          <div className="panel">
            <Pot label="Showing your ad" note={`${inr(fee?.cpm ?? 4000)} per 1,000 genuine views in your area.`} value={f.mediaBudget} onChange={(v) => set("mediaBudget", v)} />
            <div className="pot" style={{ display: "block" }}>
              <label className="switch" style={{ padding: 0 }}><span><b>Pay local creators to make videos</b><br /><span className="small muted">Anyone can apply, no follower minimum. You approve each video.</span></span>
                <input type="checkbox" checked={f.openToCreators} onChange={(e) => set("openToCreators", e.target.checked)} /></label>
              {f.openToCreators && (
                <div className="stack" style={{ marginTop: 12 }}>
                  <Pot label="Creator budget" note={`Creators get ${100 - (fee?.creatorFeePct ?? 15)}%, Adiverse keeps ${fee?.creatorFeePct ?? 15}%.`} value={f.creatorBudget} onChange={(v) => set("creatorBudget", v)} />
                  <div className="choice">{[["CPM", "Per 1,000 views"], ["CPC", "Per click"], ["CPA", "Per customer"], ["FIXED", "Per video"]].map(([k, l]) => <button key={k} className="chip" aria-pressed={f.creatorModel === k} onClick={() => set("creatorModel", k)}>{l}</button>)}</div>
                  <label className="field"><span>Rate (₹)</span><input className="input" inputMode="numeric" value={f.creatorRate} onChange={(e) => set("creatorRate", Number(e.target.value.replace(/\D/g, "")))} /></label>
                  <label className="field"><span>Brief for creators</span><textarea className="input" value={f.brief} onChange={(e) => set("brief", e.target.value)} placeholder="What to show, what to say, what to avoid" /></label>
                </div>
              )}
            </div>
            <div className="pot" style={{ display: "block" }}>
              <Pot label="Cashback for customers" note={`Paid only when you confirm a visit with their code. ${fee?.rewardFeePct ?? 10}% fee.`} value={f.rewardBudget} onChange={(v) => set("rewardBudget", v)} />
              {f.rewardBudget > 0 && <label className="field" style={{ marginTop: 10 }}><span>Cashback per customer (₹)</span><input className="input" inputMode="numeric" value={f.rewardPerRedeem} onChange={(e) => set("rewardPerRedeem", Number(e.target.value.replace(/\D/g, "")))} /><small>Covers about {Math.floor(f.rewardBudget / Math.max(1, f.rewardPerRedeem * 1.1))} customers.</small></label>}
            </div>
          </div>
          <label className="field"><span>Daily limit (optional, ₹)</span><input className="input" inputMode="numeric" value={f.dailyCap} onChange={(e) => set("dailyCap", e.target.value.replace(/\D/g, ""))} placeholder={`About ${inr(Math.round((f.mediaBudget / f.days) * 100))} a day`} /></label>
          <Estimate est={est} />
          <Nav back={() => setStep(2)} next={() => setStep(4)} />
        </div>
      )}

      {step === 4 && (
        <div className="stack-lg">
          <h2>Review</h2>
          <div className="list">
            <Row k="Ad" v={`${f.offerTitle || f.title || "Untitled"} (${({ CLAIM_DEAL: "Claim deal", WHATSAPP: "WhatsApp", SHOP: "Shop now", WEBSITE: "Visit website" } as Record<string, string>)[f.ctaType]} button)`} />
            <Row k="Where" v={`${VERSES.find((v) => v.id === f.scope)?.long}${f.scope === "LOCAL" ? `, ${f.radiusKm} km` : f.scope === "CITY" ? `, ${f.cities.join(", ")}` : f.scope === "STATE" ? `, ${f.states.join(", ")}` : ""}${f.allowExpansion && f.scope !== "GLOBAL" ? `. Can grow to ${VERSES.find((v) => v.id === f.maxScope)?.long}` : ""}`} />
            <Row k="Runs" v={`${f.days} days`} />
            <Row k="Showing your ad" v={inr(f.mediaBudget * 100)} />
            {f.openToCreators && <Row k="Creators" v={inr(f.creatorBudget * 100)} />}
            {f.rewardBudget > 0 && <Row k="Cashback" v={`${inr(f.rewardBudget * 100)} (${inr(f.rewardPerRedeem * 100)} each)`} />}
            <Row k="Total reserved now" v={<b>{inr(total * 100)}</b>} />
          </div>
          <Estimate est={est} />
          <p className="small muted">The full budget is reserved from your wallet when you submit. Our team reviews ads within a few hours to keep the feed honest. Anything not spent comes back to your wallet.</p>
          {!enough && <p className="notice warn row between wrap"><span>Your wallet has {inr(me!.wallet.balance)}. Add {inr(total * 100 - me!.wallet.balance)} to launch.</span><a className="btn sm" href="/wallet">Add money</a></p>}
          <button className="btn deal block" disabled={busy || !enough} onClick={() => launch(true)}>Submit for review</button>
          <button className="btn ghost block" disabled={busy} onClick={() => launch(false)}>Save as draft</button>
          <button className="btn ghost block" onClick={() => setStep(3)}>Back</button>
        </div>
      )}
    </main>
  );
}

function Nav({ back, next }: { back: () => void; next: () => void }) {
  return <div className="row"><button className="btn ghost" onClick={back}>Back</button><button className="btn grow" onClick={next}>Continue</button></div>;
}
function Row({ k, v }: { k: string; v: React.ReactNode }) { return <div className="row between"><span className="muted">{k}</span><span style={{ textAlign: "right" }}>{v}</span></div>; }
function Pot({ label, note, value, onChange }: { label: string; note: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="pot">
      <div><b>{label}</b><p className="small muted">{note}</p></div>
      <label><span className="sr">{label} in rupees</span>
        <div style={{ position: "relative" }}><span style={{ position: "absolute", left: 12, top: 11, color: "var(--faint)" }}>₹</span>
          <input className="input num" style={{ paddingLeft: 28 }} inputMode="numeric" value={value} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")))} /></div></label>
    </div>
  );
}
function Estimate({ est }: { est: any }) {
  if (!est) return null;
  const r = (x: { low: number; high: number }) => `${x.low.toLocaleString("en-IN")}–${x.high.toLocaleString("en-IN")}`;
  return (
    <div className="panel stack" aria-live="polite">
      <b>Estimated results</b>
      <div className="stats est">
        <div><b style={{ fontSize: 20 }}>{r(est.reach)}</b><span>People reached</span></div>
        <div><b style={{ fontSize: 20 }}>{r(est.impressions)}</b><span>Views</span></div>
        <div><b style={{ fontSize: 20 }}>{r(est.clicks)}</b><span>Taps on your button</span></div>
      </div>
      <p className={`small ${est.limitedBy === "audience" ? "notice warn" : "muted"}`}>{est.note}</p>
    </div>
  );
}
