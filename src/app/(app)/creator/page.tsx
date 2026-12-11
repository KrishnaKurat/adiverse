"use client";
import { RequireLogin, useLoad, Loading, StatusBadge, inr, compact } from "@/components/ui";

export default function Creator() { return <RequireLogin><Inner /></RequireLogin>; }

function Inner() {
  const { data } = useLoad("/api/creator");
  if (!data) return <Loading />;
  const subsByStatus = (s: string) => data.submissions.filter((x: any) => x.s.status === s).length;
  const earnedGross = data.submissions.reduce((a: number, x: any) => a + x.s.earnedGross, 0);
  return (
    <main className="page stack-lg">
      <div className="page-head"><div><h1>Creator</h1><p className="muted">Paid for verified results, not follower count.</p></div><a className="btn" href="/campaigns?tab=earn">Find briefs</a></div>
      <div className="stats">
        <div><b>{inr(data.wallet.balance, true)}</b><span>Withdrawable</span></div>
        <div><b>{inr(data.wallet.pending, true)}</b><span>In review</span></div>
        <div><b>{inr(Math.round(earnedGross * 0.85), true)}</b><span>Earned from brands</span></div>
        <div><b>{compact(data.posts.views)}</b><span>Views on {data.posts.n} posts</span></div>
      </div>
      <div className="row wrap"><a className="btn ghost sm" href="/wallet">Withdraw to UPI or bank</a></div>

      <section>
        <h3 style={{ marginBottom: 10 }}>Brand videos</h3>
        {data.submissions.length === 0 ? <div className="empty"><h3>No brand videos yet</h3><p>Apply to an open brief, get approved, then make your video.</p></div> : (
          <div className="list">{data.submissions.map(({ s, post, campaign }: any) => (
            <div key={s.id} className="row">
              <a href={`/p/${post.id}`} style={{ width: 48, height: 72, borderRadius: 6, overflow: "hidden", background: "var(--night-2)", flex: "none" }}>{post.thumbnailUrl && <img src={post.thumbnailUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}</a>
              <div className="grow"><b>{campaign.title}</b>
                <p className="small muted">{compact(post.views)} views, {post.clicks} clicks, {post.redeems} customers{s.feedback ? `. Feedback: ${s.feedback}` : ""}</p></div>
              <div style={{ textAlign: "right" }}><StatusBadge s={s.status} /><p className="small num" style={{ marginTop: 4 }}>{inr(Math.round(s.earnedGross * 0.85), true)}</p></div>
            </div>
          ))}</div>
        )}
        {subsByStatus("PENDING") > 0 && <p className="tiny faint" style={{ marginTop: 6 }}>{subsByStatus("PENDING")} waiting for the brand&apos;s review.</p>}
      </section>

      <section>
        <h3 style={{ marginBottom: 10 }}>Applications</h3>
        {data.applications.length === 0 ? <div className="empty"><p>You haven&apos;t applied to any briefs yet.</p></div> : (
          <div className="list">{data.applications.map(({ a, campaign }: any) => (
            <div key={a.id} className="row between">
              <div><b>{campaign.title}</b><p className="small muted">{{ FIXED: `${inr(campaign.creatorRate)} per video`, CPM: `${inr(campaign.creatorRate)} per 1,000 views`, CPC: `${inr(campaign.creatorRate)} per click`, CPA: `${inr(campaign.creatorRate)} per customer` }[campaign.creatorModel as string]}</p></div>
              <div className="row">{a.status === "APPROVED" && campaign.status === "ACTIVE" && <a className="btn sm" href={`/create?campaign=${campaign.id}`}>Make video</a>}<StatusBadge s={a.status} /></div>
            </div>
          ))}</div>
        )}
      </section>
    </main>
  );
}
