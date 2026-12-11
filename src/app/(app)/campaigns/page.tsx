"use client";
import { useEffect, useState } from "react";
import { api, useApp, useAction, useLoad, Loading, Sheet, StatusBadge, inr, daysLeft, verseName, cap } from "@/components/ui";

export default function Campaigns() {
  const { me } = useApp();
  const [tab, setTab] = useState<"deals" | "earn">("deals");
  useEffect(() => { if (new URLSearchParams(location.search).get("tab") === "earn") setTab("earn"); }, []);
  return (
    <main className="page">
      <div className="page-head">
        <h1>Campaigns</h1>
        {me?.user.isAdvertiser && <a className="btn deal sm" href="/business/new">New campaign</a>}
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "deals"} onClick={() => setTab("deals")}>My deals</button>
        <button role="tab" aria-selected={tab === "earn"} onClick={() => setTab("earn")}>Earn as a creator</button>
      </div>
      {tab === "deals" ? <Deals /> : <Earn />}
    </main>
  );
}

function Deals() {
  const { me } = useApp();
  const { data } = useLoad(me ? "/api/claims" : null);
  const [open, setOpen] = useState<any>(null);
  if (!me) return <div className="empty"><h3>Your claimed deals live here</h3><p>Sign in, then tap “Claim deal” on any offer in your feed.</p><a className="btn" style={{ marginTop: 14 }} href="/login">Sign in</a></div>;
  if (!data) return <Loading />;
  if (!data.claims.length) return <div className="empty"><h3>No deals claimed yet</h3><p>Find offers from places near you in the Offers tab of your feed.</p><a className="btn deal" style={{ marginTop: 14 }} href="/feed">Find deals</a></div>;
  return (
    <>
      <div className="list">
        {data.claims.map(({ c, campaign, business }: any) => (
          <button key={c.id} onClick={() => setOpen({ c, campaign, business })} className="row" style={{ width: "100%", background: "none", border: 0, textAlign: "left", cursor: "pointer", color: "inherit", font: "inherit" }}>
            <div className="grow">
              <b>{campaign.offerTitle || campaign.title}</b>
              <p className="small muted">{business?.name}{business?.city ? `, ${business.city}` : ""}. {c.status === "REDEEMED" ? `Redeemed${c.rewardPaid ? `, ${inr(c.rewardPaid)} cashback` : ""}` : `Ends in ${daysLeft(campaign.endAt)} days`}</p>
            </div>
            <StatusBadge s={c.status} />
          </button>
        ))}
      </div>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.campaign.offerTitle}>
        {open && <div className="stack">
          <div className="code">{open.c.code}</div>
          <p className="small muted">{open.campaign.offerDetails}</p>
          {open.business?.address && <p className="small"><b>Where:</b> {open.business.address}</p>}
          {open.campaign.rewardPerRedeem > 0 && open.c.status !== "REDEEMED" && <p className="notice small">You get {inr(open.campaign.rewardPerRedeem)} cashback when the shop enters this code. It becomes withdrawable after a short review.</p>}
        </div>}
      </Sheet>
    </>
  );
}

function Earn() {
  const { me, refresh } = useApp();
  const { data, reload } = useLoad("/api/marketplace");
  const [open, setOpen] = useState<any>(null);
  const [pitch, setPitch] = useState("");
  const { busy, run } = useAction();
  if (!data) return <Loading />;
  const model = (c: any) => ({ FIXED: `${inr(c.creatorRate)} per approved video`, CPM: `${inr(c.creatorRate)} per 1,000 views`, CPC: `${inr(c.creatorRate)} per click`, CPA: `${inr(c.creatorRate)} per customer who redeems` }[c.creatorModel as string]);
  return (
    <div className="stack-lg">
      {me && !me.user.isCreator && (
        <div className="notice row between wrap"><span>Turn on your creator profile to apply. There&apos;s no follower minimum.</span>
          <button className="btn sm" disabled={busy} onClick={() => run(async () => { await api("/api/me", { method: "PATCH", body: { becomeCreator: true } }); await refresh(); }, "You're a creator now")}>Become a creator</button></div>
      )}
      {data.campaigns.length === 0 ? (
        <div className="empty"><h3>No open briefs right now</h3><p>New campaigns from businesses appear here. Check back soon, and keep posting meanwhile.</p></div>
      ) : (
        <div className="list">
          {data.campaigns.map((c: any) => (
            <button key={c.id} onClick={() => { setOpen(c); setPitch(""); }} style={{ width: "100%", background: "none", border: 0, textAlign: "left", cursor: "pointer", color: "inherit", font: "inherit", display: "block" }}>
              <div className="row between"><b>{c.title}</b>{c.myStatus ? <StatusBadge s={c.myStatus} /> : <span className="badge ok">{inr(c.budgetLeft)} left</span>}</div>
              <p className="small muted" style={{ marginTop: 4 }}>{c.business}. {model(c)}. {verseName(c.scope)}{c.cities[0] ? `, ${c.cities[0]}` : ""}. {daysLeft(c.endAt)} days left.</p>
            </button>
          ))}
        </div>
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.title}>
        {open && <div className="stack">
          <p className="small muted">{open.business}{open.verified ? " (verified)" : ""}, {cap(open.category)}</p>
          <div className="panel flat" style={{ background: "var(--violet-wash)" }}><b>You earn</b><p>{model(open)}. Adiverse keeps 15%. Earnings clear after a short fraud review.</p></div>
          {open.brief && <div><b>Brief</b><p style={{ whiteSpace: "pre-wrap" }}>{open.brief}</p></div>}
          {open.offerTitle && <p><b>Offer to feature:</b> {open.offerTitle}</p>}
          <p className="small muted">{open.approved} of {open.maxCreators} creator spots filled.</p>
          {open.myStatus === "APPROVED" ? <a className="btn block" href={`/create?campaign=${open.id}`}>Make your video</a>
            : open.myStatus ? <p className="notice">You applied. The business will review your profile.</p>
            : me?.user.isCreator ? (<>
              <label className="field"><span>Why you? (optional)</span><textarea className="input" value={pitch} onChange={(e) => setPitch(e.target.value)} maxLength={500} placeholder="Your style, your area, what you'd make" /></label>
              <button className="btn block" disabled={busy} onClick={() => run(async () => { await api(`/api/campaigns/${open.id}/apply`, { body: { pitch } }); setOpen(null); reload(); }, "Applied")}>Apply</button>
            </>) : <p className="notice">{me ? "Become a creator above to apply." : <><a href="/register?role=creator">Create a creator account</a> to apply.</>}</p>}
        </div>}
      </Sheet>
    </div>
  );
}
