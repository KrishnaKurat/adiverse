"use client";
import { useEffect, useState } from "react";
import { api, useApp, useAction, RequireLogin, Avatar, Sheet, VERSES, inr, Icon, cap } from "@/components/ui";

export default function Me() { return <RequireLogin><MeInner /></RequireLogin>; }

function MeInner() {
  const { me, refresh, toast } = useApp();
  const u = me!.user;
  const [meta, setMeta] = useState<any>(null);
  const [f, setF] = useState({ name: u.name, handle: u.handle, bio: u.bio, city: u.city ?? "", birthYear: u.birthYear ?? "" });
  const [interests, setInterests] = useState<string[]>(u.interests);
  const [verseStates, setVerseStates] = useState<string[]>(u.verseStates);
  const [biz, setBiz] = useState({ name: me!.business?.name ?? "", category: me!.business?.category ?? "general", website: me!.business?.website ?? "", whatsapp: me!.business?.whatsapp ?? "", address: me!.business?.address ?? "", gstin: me!.business?.gstin ?? "" });
  const [del, setDel] = useState(false), [pw, setPw] = useState("");
  const [theme, setTheme] = useState("system");
  const { busy, run } = useAction();
  useEffect(() => { api("/api/meta").then(setMeta).catch(() => {}); try { setTheme(localStorage.getItem("adv_theme") ?? "system"); } catch {} }, []);

  const patch = (body: object, msg = "Saved") => run(async () => { await api("/api/me", { method: "PATCH", body }); await refresh(); }, msg);
  const saveProfile = (e: React.FormEvent) => { e.preventDefault(); patch({ name: f.name, handle: f.handle, bio: f.bio, ...(f.city !== (u.city ?? "") && { city: f.city }), ...(f.birthYear && { birthYear: Number(f.birthYear) }) }); };
  const gps = () => navigator.geolocation?.getCurrentPosition((p) => patch({ lat: p.coords.latitude, lng: p.coords.longitude }, "Location updated"), () => toast("Location permission was denied.", true));
  const toggle = (arr: string[], v: string, set: (x: string[]) => void, max = 10) => set(arr.includes(v) ? arr.filter((x) => x !== v) : arr.length < max ? [...arr, v] : arr);
  const applyTheme = (t: string) => { setTheme(t); try { localStorage.setItem("adv_theme", t); } catch {} if (t === "system") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", t); };
  const invite = `${typeof location !== "undefined" ? location.origin : ""}/register?ref=${u.referralCode}`;

  return (
    <main className="page narrow stack-lg">
      <div className="row" style={{ gap: 16 }}>
        <Avatar name={u.name} size={64} />
        <div className="grow"><h1 style={{ fontSize: 26 }}>{u.name}</h1><a className="muted" href={`/u/${u.handle}`}>@{u.handle}, view public profile</a></div>
      </div>

      <div className="stats">
        <div><b>{inr(me!.wallet.balance)}</b><span>Wallet</span></div>
        <div><b>{inr(me!.wallet.pending)}</b><span>In review</span></div>
        <div><b>{me!.referrals}</b><span>Friends invited</span></div>
      </div>
      <div className="row wrap"><a className="btn ghost sm" href="/wallet"><Icon name="wallet" size={18} />Wallet</a>
        {u.isCreator && <a className="btn ghost sm" href="/creator"><Icon name="spark" size={18} />Creator dashboard</a>}
        {u.isAdvertiser && <a className="btn ghost sm" href="/business"><Icon name="chart" size={18} />Business dashboard</a>}
        {u.adminRole !== "NONE" && <a className="btn ghost sm" href="/admin"><Icon name="shield" size={18} />Admin</a>}</div>

      <section className="panel stack">
        <h3>Invite friends</h3>
        <p className="small muted">When a friend joins with your link and redeems their first deal, you both get cashback.</p>
        <div className="row"><input className="input grow" readOnly value={invite} aria-label="Invite link" /><button className="btn sm" onClick={() => { navigator.clipboard.writeText(invite); toast("Invite link copied"); }}>Copy</button></div>
      </section>

      <form className="panel stack" onSubmit={saveProfile}>
        <h3>Profile</h3>
        <label className="field"><span>Name</span><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="field"><span>Handle</span><input className="input" value={f.handle} onChange={(e) => setF({ ...f, handle: e.target.value })} /></label>
        <label className="field"><span>Bio</span><textarea className="input" maxLength={200} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></label>
        <label className="field"><span>Birth year</span><input className="input" inputMode="numeric" value={f.birthYear} onChange={(e) => setF({ ...f, birthYear: e.target.value.replace(/\D/g, "").slice(0, 4) })} /><small>Only used to show age-appropriate ads. Never shown publicly.</small></label>
        <button className="btn" disabled={busy}>Save profile</button>
      </form>

      <section className="panel stack">
        <h3>Location and Verses</h3>
        <p className="small muted">{u.city ? `You're in ${u.city}${u.state ? `, ${u.state}` : ""}.` : "Set your location to see what's nearby."}</p>
        <div className="row wrap">
          <button className="btn ghost sm" onClick={gps}><Icon name="pin" size={18} />Use GPS</button>
          <input className="input grow" list="cities" placeholder="Or type your city" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} style={{ minWidth: 160 }} />
          <button className="btn sm" onClick={() => patch({ city: f.city })} disabled={!f.city || busy}>Set city</button>
          <datalist id="cities">{meta?.cities.map((c: any) => <option key={c.name} value={c.name} />)}</datalist>
        </div>
        <label className="field"><span>Open the app in</span>
          <div className="choice">{VERSES.map((v) => <button key={v.id} className="chip" aria-pressed={u.defaultVerse === v.id} onClick={() => patch({ defaultVerse: v.id })}>{v.long}</button>)}</div></label>
        <label className="field"><span>LocalVerse radius: {u.localRadiusKm} km</span>
          <input type="range" min={1} max={50} defaultValue={u.localRadiusKm} onMouseUp={(e) => patch({ localRadiusKm: Number((e.target as HTMLInputElement).value) })} onTouchEnd={(e) => patch({ localRadiusKm: Number((e.target as HTMLInputElement).value) })} style={{ width: "100%" }} /></label>
        <div className="field"><span style={{ display: "block", fontWeight: 600, fontSize: 14, marginBottom: 6 }}>StateVerse shows</span>
          <div className="choice" style={{ maxHeight: 160, overflowY: "auto" }}>{meta?.states.map((s: string) => <button key={s} className="chip" aria-pressed={verseStates.includes(s)} onClick={() => toggle(verseStates, s, setVerseStates)}>{s}</button>)}</div>
          <button className="btn sm" style={{ marginTop: 10 }} onClick={() => patch({ verseStates })}>Save states</button>
          <small className="faint" style={{ display: "block", marginTop: 4 }}>{verseStates.length ? "" : `Defaults to your own state${u.state ? ` (${u.state})` : ""}.`}</small></div>
      </section>

      <section className="panel stack">
        <h3>Interests</h3>
        <div className="choice">{meta?.categories.map((c: string) => <button key={c} className="chip" aria-pressed={interests.includes(c)} onClick={() => toggle(interests, c, setInterests)}>{cap(c)}</button>)}</div>
        <button className="btn sm" onClick={() => patch({ interests })} disabled={busy}>Save interests</button>
      </section>

      {!u.isCreator && (
        <section className="panel row between wrap"><div><h3>Become a creator</h3><p className="small muted">Make videos for local brands and get paid for real views. No follower minimum.</p></div>
          <button className="btn" disabled={busy} onClick={() => patch({ becomeCreator: true }, "Creator profile on")}>Turn on</button></section>
      )}

      <form className="panel stack" onSubmit={(e) => { e.preventDefault(); patch({ business: biz }, u.isAdvertiser ? "Business details saved" : "Business profile created"); }}>
        <h3>{u.isAdvertiser ? "Business details" : "Advertise a business"}</h3>
        <label className="field"><span>Business name</span><input className="input" required value={biz.name} onChange={(e) => setBiz({ ...biz, name: e.target.value })} /></label>
        <label className="field"><span>Category</span><select className="input" value={biz.category} onChange={(e) => setBiz({ ...biz, category: e.target.value })}>{meta?.categories.map((c: string) => <option key={c} value={c}>{cap(c)}</option>)}</select></label>
        <label className="field"><span>Address</span><input className="input" value={biz.address} onChange={(e) => setBiz({ ...biz, address: e.target.value })} placeholder="Shown on claimed deals" /></label>
        <label className="field"><span>WhatsApp number</span><input className="input" inputMode="tel" value={biz.whatsapp} onChange={(e) => setBiz({ ...biz, whatsapp: e.target.value })} placeholder="+919876543210" /></label>
        <label className="field"><span>Website</span><input className="input" type="url" value={biz.website} onChange={(e) => setBiz({ ...biz, website: e.target.value })} placeholder="https://" /></label>
        <label className="field"><span>GSTIN (optional)</span><input className="input" value={biz.gstin} onChange={(e) => setBiz({ ...biz, gstin: e.target.value.toUpperCase() })} /><small>Add it to get GST invoices for your ad spend.</small></label>
        <button className="btn" disabled={busy}>{u.isAdvertiser ? "Save business" : "Create business profile"}</button>
      </form>

      <section className="panel stack">
        <h3>Privacy and data</h3>
        <label className="switch"><span><b>Interest-based ads</b><br /><span className="small muted">Off means ads use only your Verse and location, not what you like or watch.</span></span>
          <input type="checkbox" checked={u.personalizedAds} onChange={(e) => patch({ personalizedAds: e.target.checked })} /></label>
        <div className="field"><span style={{ display: "block", fontWeight: 600, fontSize: 14, marginBottom: 6 }}>Theme</span>
          <div className="choice">{["system", "light", "dark"].map((t) => <button key={t} className="chip" aria-pressed={theme === t} onClick={() => applyTheme(t)}>{cap(t)}</button>)}</div></div>
        <div className="row wrap">
          <a className="btn ghost sm" href="/api/me/export">Download my data</a>
          <button className="btn ghost sm" onClick={() => run(async () => { await api("/api/auth/logout", { body: {} }); location.href = "/"; })}>Sign out</button>
          <button className="btn ghost sm" style={{ color: "var(--red)" }} onClick={() => setDel(true)}>Delete account</button>
        </div>
      </section>

      <Sheet open={del} onClose={() => setDel(false)} title="Delete your account?">
        <div className="stack">
          <p>Your profile, posts, comments and likes will be removed. Payment and payout records are kept in anonymised form because tax law requires it. This can&apos;t be undone.</p>
          {(me!.wallet.balance > 0 || me!.wallet.pending > 0) && <p className="notice warn">Withdraw your {inr(me!.wallet.balance + me!.wallet.pending)} first.</p>}
          <label className="field"><span>Enter your password to confirm</span><input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <button className="btn danger block" disabled={!pw || busy} onClick={() => run(async () => { await api("/api/me", { method: "DELETE", body: { password: pw } }); location.href = "/"; })}>Delete my account</button>
        </div>
      </Sheet>
    </main>
  );
}
