"use client";
import { useEffect, useState } from "react";
import { api, Wordmark } from "@/components/ui";

const ROLES = [
  { id: "viewer", t: "Discover deals", d: "Find offers near you and earn cashback when you use them." },
  { id: "creator", t: "Create and earn", d: "Make videos for brands and get paid for real views. No follower minimum." },
  { id: "business", t: "Advertise my business", d: "Reach people nearby, across your state or all of India." },
] as const;
const CATS = ["cafe", "food", "fashion", "beauty", "fitness", "tech", "education", "services", "home", "travel", "events", "health", "auto", "finance", "startup", "general"];

export default function Register() {
  const [role, setRole] = useState<string>("viewer");
  const [f, setF] = useState({ name: "", email: "", password: "", city: "", businessName: "", businessCategory: "cafe", referralCode: "", acceptTerms: false });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cities, setCities] = useState<string[]>([]);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get("role")) setRole(q.get("role")!);
    if (q.get("ref")) setF((x) => ({ ...x, referralCode: q.get("ref")!.toUpperCase() }));
    api("/api/meta").then((m) => setCities(m.cities.map((c: any) => c.name))).catch(() => {});
  }, []);
  const set = (k: string, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      await api("/api/auth/register", { body: { ...f, role, referralCode: f.referralCode || undefined, businessName: role === "business" ? f.businessName : undefined, businessCategory: role === "business" ? f.businessCategory : undefined } });
      location.href = role === "business" ? "/business/new" : role === "creator" ? "/campaigns?tab=earn" : "/feed";
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't create your account."); setBusy(false); }
  };
  return (
    <main className="auth">
      <form className="card stack-lg" onSubmit={submit}>
        <div><Wordmark /><h1 style={{ marginTop: 18, fontSize: 30 }}>Create your account</h1><p className="muted" style={{ marginTop: 6 }}>Free, and no followers needed.</p></div>
        <div className="role-pick" role="group" aria-label="What brings you here?">
          {ROLES.map((r) => <button type="button" key={r.id} aria-pressed={role === r.id} onClick={() => setRole(r.id)}><b>{r.t}</b><span>{r.d}</span></button>)}
        </div>
        <div className="stack">
          {role === "business" && (<>
            <label className="field"><span>Business name</span><input className="input" required value={f.businessName} onChange={(e) => set("businessName", e.target.value)} placeholder="Chai Point, Vijay Nagar" /></label>
            <label className="field"><span>What do you sell?</span>
              <select className="input" value={f.businessCategory} onChange={(e) => set("businessCategory", e.target.value)}>{CATS.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}</select></label>
          </>)}
          <label className="field"><span>{role === "business" ? "Your name" : "Name"}</span><input className="input" required autoComplete="name" value={f.name} onChange={(e) => set("name", e.target.value)} /></label>
          <label className="field"><span>Email</span><input className="input" type="email" required autoComplete="email" value={f.email} onChange={(e) => set("email", e.target.value)} /></label>
          <label className="field"><span>Password</span><input className="input" type="password" required minLength={8} autoComplete="new-password" value={f.password} onChange={(e) => set("password", e.target.value)} /><small>At least 8 characters.</small></label>
          <label className="field"><span>City</span><input className="input" list="cities" value={f.city} onChange={(e) => set("city", e.target.value)} placeholder="Indore" /><small>Used for your LocalVerse. You can use GPS later.</small></label>
          <datalist id="cities">{cities.map((c) => <option key={c} value={c} />)}</datalist>
          {f.referralCode && <p className="notice small">Invited with code <b>{f.referralCode}</b></p>}
          <label className="row small" style={{ alignItems: "flex-start" }}>
            <input type="checkbox" checked={f.acceptTerms} onChange={(e) => set("acceptTerms", e.target.checked)} style={{ marginTop: 4 }} required />
            <span>I agree to the <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy Policy</a>, and I&apos;m 13 or older.</span>
          </label>
        </div>
        {err && <p className="notice bad" role="alert">{err}</p>}
        <button className="btn block" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
        <p className="small muted" style={{ textAlign: "center" }}>Already have an account? <a href="/login">Sign in</a></p>
      </form>
    </main>
  );
}
