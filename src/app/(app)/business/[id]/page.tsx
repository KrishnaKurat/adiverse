"use client";
import { use, useState } from "react";
import { api, useAction, useLoad, RequireLogin, Loading, ErrorState, StatusBadge, Sheet, VERSES, inr, compact, daysLeft, cap } from "@/components/ui";

export default function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RequireLogin><Inner id={id} /></RequireLogin>;
}

/** The campaign's Verses as rings: filled up to where it reaches now, dashed up to where it's allowed to grow. */
function VerseRings({ scope, effective, max }: { scope: string; effective: string; max: string }) {
  const idx = (v: string) => VERSES.findIndex((x) => x.id === v);
  const e = idx(effective), m = idx(max), s = idx(scope);
  return (
    <div className="row" style={{ gap: 20, alignItems: "center" }}>
      <svg width="132" height="132" viewBox="0 0 132 132" aria-hidden="true" style={{ flex: "none" }}>
        {VERSES.map((v, i) => (
          <circle key={v.id} cx="66" cy="66" r={14 + i * 12.5} fill="none"
            stroke={i <= e ? "#FFB627" : i <= m ? "#6D4AFF" : "var(--border)"} strokeWidth={i <= e ? 3 : 1.6} strokeDasharray={i > e && i <= m ? "4 4" : undefined} />
        ))}
        <circle cx="66" cy="66" r="6" fill="#6D4AFF" />
      </svg>
      <div className="stack small">
        <p><b>Reaching now:</b> {VERSES[e].long}{e > s ? ` (grew from ${VERSES[s].long})` : ""}</p>
        {m > e ? <p className="muted">Can grow up to {VERSES[m].long} if engagement stays strong.</p> : <p className="muted">{m === s ? "Expansion is off." : "Reached its furthest allowed Verse."}</p>}
      </div>
    </div>
  );
}

function Inner({ id }: { id: string }) {
  const { data, error, reload } = useLoad(`/api/campaigns/${id}`);
  const [code, setCode] = useState("");
  const [review, setReview] = useState<any>(null);
  const [feedback, setFeedback] = useState("");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const { busy, run } = useAction();
  if (error) return <main className="page"><ErrorState message={error} retry={reload} /></main>;
  if (!data) return <Loading />;
  if (data.view !== "owner") { if (typeof window !== "undefined") location.replace("/campaigns?tab=earn"); return <Loading />; }
  const c = data.campaign, t = data.totals, m = data.money;
  const act = (a: string, msg: string) => run(async () => { await api(`/api/campaigns/${id}/${a}`, { body: {} }); await reload(); }, msg);
  const creatives = data.posts.filter((p: any) => !p.submission);
  const subs = data.posts.filter((p: any) => p.submission);
  const maxDay = Math.max(1, ...data.daily.map((d: any) => d.impressions));
  const ctr = t.impressions ? ((t.clicks + t.claims) / t.impressions) * 100 : 0;

  return (
    <main className="page stack-lg">
      <div className="page-head">
        <div><a href="/business" className="small muted">All campaigns</a><h1 style={{ marginTop: 4 }}>{c.title}</h1>
          <div className="row" style={{ marginTop: 8 }}><StatusBadge s={c.status} />{c.status === "ACTIVE" && <span className="small muted">{daysLeft(c.endAt)} days left</span>}</div></div>
        <div className="row wrap">
          {c.status === "DRAFT" && <button className="btn deal" disabled={busy} onClick={() => act("submit", "Submitted for review")}>Submit for review</button>}
          {c.status === "ACTIVE" && <button className="btn ghost" disabled={busy} onClick={() => act("pause", "Paused")}>Pause</button>}
          {c.status === "PAUSED" && <button className="btn" disabled={busy} onClick={() => act("resume", "Running again")}>Resume</button>}
          {["ACTIVE", "PAUSED", "PENDING_REVIEW", "DRAFT"].includes(c.status) && <button className="btn ghost" onClick={() => setConfirmEnd(true)}>{c.status === "DRAFT" ? "Delete" : "End"}</button>}
        </div>
      </div>

      {c.status === "REJECTED" && <p className="notice bad">Not approved: {c.rejectionReason}. Your budget was returned to your wallet.</p>}
      {c.status === "PENDING_REVIEW" && <p className="notice">Our team is reviewing this campaign. It usually takes a few hours. Add your ad video now so it&apos;s ready.</p>}
      {creatives.length === 0 && !["COMPLETED", "REJECTED"].includes(c.status) && (
        <div className="panel row between wrap" style={{ borderColor: "var(--marigold)", borderWidth: 2 }}>
          <div><b>Add your ad</b><p className="small muted">Upload a vertical video or photos. {c.openToCreators ? "Creators can add their own videos too." : ""}</p></div>
          <a className="btn deal" href={`/create?campaign=${id}`}>Upload</a>
        </div>
      )}

      <div className="stats">
        <div><b>{compact(t.uniqueReach)}</b><span>People reached</span></div>
        <div><b>{compact(t.impressions)}</b><span>Views</span></div>
        <div><b>{compact(t.clicks + t.claims)}</b><span>Taps ({ctr.toFixed(1)}%)</span></div>
        <div><b>{t.redeems}</b><span>Customers who came in</span></div>
      </div>

      <div className="split" style={{ display: "grid", gap: 24 }}>
        <section className="panel stack">
          <h3>Reach</h3>
          <VerseRings scope={c.scope} effective={c.effectiveScope} max={c.maxScope} />
          {data.daily.length > 0 && (<>
            <div className="chart" aria-label="Views per day">{data.daily.map((d: any) => <div key={d.d} style={{ height: `${(d.impressions / maxDay) * 100}%` }} data-tip={`${d.d}: ${d.impressions} views, ${d.clicks + d.claims} taps`} />)}</div>
            <p className="tiny faint">Views per day</p>
          </>)}
        </section>

        <section className="panel stack">
          <h3>Where your money went</h3>
          {[["Showing your ad", m.media], ["Creators", m.creators], ["Cashback", m.rewards]].filter(([, x]: any) => x.budget > 0).map(([l, x]: any) => (
            <div key={l}><div className="row between small"><span>{l}</span><span className="num">{inr(x.spent)} of {inr(x.budget)}</span></div><div className="bar" style={{ marginTop: 6 }}><i style={{ width: `${Math.min(100, (x.spent / Math.max(1, x.budget)) * 100)}%` }} /></div></div>
          ))}
          <p className="small muted">Included above: {inr(m.platformFees)} in Adiverse fees on creator payouts and cashback.</p>
          {t.blockedEvents > 0 && <p className="small"><b>{compact(t.blockedEvents)}</b> fake or repeat interactions were blocked and not charged{Object.keys(t.blockedReasons).length ? ` (${Object.entries(t.blockedReasons).map(([k, n]) => `${cap(String(k))}: ${n}`).join(", ")})` : ""}.</p>}
        </section>
      </div>

      {c.ctaType === "CLAIM_DEAL" && ["ACTIVE", "PAUSED", "COMPLETED"].includes(c.status) && (
        <section className="panel stack">
          <h3>Confirm a customer visit</h3>
          <p className="small muted">Ask the customer for their Adiverse code and enter it here. {c.rewardPerRedeem ? `They get ${inr(c.rewardPerRedeem)} cashback.` : ""}</p>
          <form className="row" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await api(`/api/campaigns/${id}/redeem`, { body: { code } }); setCode(""); await reload(); return r; }, "Code accepted. Visit confirmed."); }}>
            <input className="input grow num" style={{ textTransform: "uppercase", letterSpacing: ".12em", fontWeight: 700 }} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD2345" maxLength={12} aria-label="Customer code" />
            <button className="btn deal" disabled={busy || code.length < 6}>Confirm</button>
          </form>
        </section>
      )}

      <section>
        <div className="row between" style={{ marginBottom: 10 }}><h3>Your ads</h3>{!["COMPLETED", "REJECTED"].includes(c.status) && <a className="btn ghost sm" href={`/create?campaign=${id}`}>Add another</a>}</div>
        {creatives.length === 0 ? <p className="muted small">None yet.</p> : <PostList posts={creatives} />}
      </section>

      {c.openToCreators && (<>
        <section>
          <h3 style={{ marginBottom: 10 }}>Creator applications</h3>
          {data.applications.length === 0 ? <p className="muted small">No applications yet. Open briefs appear in every creator&apos;s marketplace.</p> : (
            <div className="list">{data.applications.map(({ a, creator }: any) => (
              <div key={a.id} className="row between wrap">
                <div className="grow"><a href={`/u/${creator.handle}`}><b>{creator.name}</b></a> <span className="small muted">@{creator.handle}{creator.city ? `, ${creator.city}` : ""}</span>{a.pitch && <p className="small">{a.pitch}</p>}</div>
                {a.status === "APPLIED" ? <div className="row">
                  <button className="btn sm" disabled={busy} onClick={() => run(async () => { await api(`/api/applications/${a.id}`, { body: { approve: true } }); await reload(); }, "Approved. They can now submit videos.")}>Approve</button>
                  <button className="btn ghost sm" disabled={busy} onClick={() => run(async () => { await api(`/api/applications/${a.id}`, { body: { approve: false } }); await reload(); })}>Decline</button>
                </div> : <StatusBadge s={a.status} />}
              </div>
            ))}</div>
          )}
        </section>
        <section>
          <h3 style={{ marginBottom: 10 }}>Creator videos</h3>
          {subs.length === 0 ? <p className="muted small">Approved creators&apos; videos appear here for your review.</p> : <PostList posts={subs} onReview={(p) => { setReview(p); setFeedback(""); }} />}
        </section>
      </>)}

      <Sheet open={!!review} onClose={() => setReview(null)} title={`Video by @${review?.author.handle}`}>
        {review && <div className="stack">
          {review.type === "VIDEO" ? <video src={review.mediaUrls[0]} controls playsInline style={{ maxHeight: 420, margin: "0 auto", borderRadius: 10 }} /> : <img src={review.mediaUrls[0]} alt="" style={{ maxHeight: 420, margin: "0 auto" }} />}
          <p>{review.caption}</p>
          <label className="field"><span>Feedback (optional)</span><input className="input" value={feedback} onChange={(e) => setFeedback(e.target.value)} /></label>
          <div className="row">
            <button className="btn grow" disabled={busy} onClick={() => run(async () => { await api(`/api/submissions/${review.submission.id}`, { body: { approve: true, feedback } }); setReview(null); await reload(); }, "Approved. It's now running as your ad.")}>Approve and run</button>
            <button className="btn ghost" disabled={busy} onClick={() => run(async () => { await api(`/api/submissions/${review.submission.id}`, { body: { approve: false, feedback } }); setReview(null); await reload(); })}>Reject</button>
          </div>
        </div>}
      </Sheet>
      <Sheet open={confirmEnd} onClose={() => setConfirmEnd(false)} title={c.status === "DRAFT" ? "Delete this draft?" : "End this campaign?"}>
        <div className="stack">
          <p>{c.status === "DRAFT" ? "The draft will be deleted." : "Your ads stop showing now. Creators are paid for what they've earned, and the rest of your budget returns to your wallet."}</p>
          <button className="btn danger block" disabled={busy} onClick={() => run(async () => { const r = await api(`/api/campaigns/${id}/end`, { body: {} }); if (r.deleted) location.href = "/business"; else { setConfirmEnd(false); await reload(); } }, c.status === "DRAFT" ? "Draft deleted" : "Campaign ended")}>{c.status === "DRAFT" ? "Delete draft" : "End campaign"}</button>
        </div>
      </Sheet>
    </main>
  );
}

function PostList({ posts, onReview }: { posts: any[]; onReview?: (p: any) => void }) {
  return (
    <div className="list">{posts.map((p) => (
      <div key={p.id} className="row">
        <a href={`/p/${p.id}`} style={{ width: 48, height: 72, borderRadius: 6, overflow: "hidden", background: "var(--night-2)", flex: "none" }}>{p.thumbnailUrl && <img src={p.thumbnailUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}</a>
        <div className="grow">
          <p className="small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.caption || "No caption"}</p>
          <p className="tiny muted">{compact(p.impressions)} views, {p.likeCount} likes, {p.shareCount} shares, {p.clickCount + p.claimCount} taps{p.submission ? `. Creator earned ${inr(p.submission.earnedGross)}` : ""}</p>
        </div>
        {p.submission?.status === "PENDING" && onReview && p.status !== "PROCESSING" ? <button className="btn sm" onClick={() => onReview(p)}>Review</button> : <StatusBadge s={p.submission?.status === "PENDING" ? p.status : p.submission?.status ?? p.status} />}
      </div>
    ))}</div>
  );
}
