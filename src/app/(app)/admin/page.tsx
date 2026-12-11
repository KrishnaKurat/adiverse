"use client";
import { useState } from "react";
import { api, useApp, useAction, useLoad, RequireLogin, Loading, StatusBadge, inr, compact, ago, verseName, cap } from "@/components/ui";

const TABS = [["overview", "Overview"], ["campaigns", "Campaigns"], ["reports", "Reports"], ["withdrawals", "Payouts"], ["fraud", "Fraud"], ["users", "Users"], ["settings", "Settings"], ["audit", "Audit log"]] as const;
const NEED: Record<string, number> = { users: 2, withdrawals: 2, settings: 2, audit: 2 };
const RANK: Record<string, number> = { NONE: 0, MODERATOR: 1, ADMIN: 2, SUPERADMIN: 3 };

export default function Admin() { return <RequireLogin need="admin"><Inner /></RequireLogin>; }

function Inner() {
  const { me } = useApp();
  const [tab, setTab] = useState("overview");
  const rank = RANK[me!.user.adminRole];
  return (
    <main className="page" style={{ maxWidth: 1180 }}>
      <div className="page-head"><div><h1>Admin</h1><p className="muted">{cap(me!.user.adminRole)} access</p></div></div>
      <div className="tabs" role="tablist">{TABS.filter(([k]) => rank >= (NEED[k] ?? 1)).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === "overview" && <Overview />}
      {tab === "campaigns" && <Campaigns />}
      {tab === "reports" && <Reports />}
      {tab === "withdrawals" && <Withdrawals />}
      {tab === "fraud" && <Fraud />}
      {tab === "users" && <Users super={rank >= 3} />}
      {tab === "settings" && <Settings />}
      {tab === "audit" && <Audit />}
    </main>
  );
}

function Overview() {
  const { data, reload } = useLoad("/api/admin/overview");
  const { busy, run } = useAction();
  if (!data) return <Loading />;
  const g = data.growth, max = Math.max(1, ...g.map((x: any) => x.n));
  return (
    <div className="stack-lg">
      <div className="stats">
        <div><b>{compact(data.users.total)}</b><span>Users</span></div>
        <div><b>{compact(data.users.active24h)}</b><span>Active today</span></div>
        <div><b>{compact(data.users.active30d)}</b><span>Active, 30 days</span></div>
        <div><b>{compact(data.users.creators)}</b><span>Creators</span></div>
        <div><b>{compact(data.users.advertisers)}</b><span>Advertisers</span></div>
      </div>
      <div className="stats">
        <div><b>{inr(data.money.adSpend)}</b><span>Ad spend delivered</span></div>
        <div><b>{inr(data.money.platformRevenue)}</b><span>Platform revenue</span></div>
        <div><b>{inr(data.money.creators)}</b><span>Paid to creators</span></div>
        <div><b>{inr(data.money.payoutsPending)}</b><span>{data.money.withdrawalsPending} payouts waiting</span></div>
      </div>
      <div className="stats">
        <div><b>{data.campaigns.active}</b><span>Live campaigns</span></div>
        <div><b>{data.campaigns.pendingReview}</b><span>Awaiting review</span></div>
        <div><b>{compact(data.engagement.impressions)}</b><span>Valid ad views</span></div>
        <div><b>{compact(data.engagement.blockedEvents)}</b><span>Blocked as invalid</span></div>
        <div><b>{data.queues.reports + data.queues.fraud}</b><span>Reports and fraud alerts open</span></div>
      </div>
      {g.length > 0 && <div className="panel stack"><h3>Sign-ups, last 14 days</h3><div className="chart">{g.map((x: any) => <div key={x.d} style={{ height: `${(x.n / max) * 100}%` }} data-tip={`${x.d}: ${x.n}`} />)}</div></div>}
      <div className="panel row between wrap"><div><b>Sample content</b><p className="small muted">Adds 10 sample businesses in 7 cities, 6 creators and 16 viewers, with photo, video and carousel posts, likes, comments, claimed deals, creator applications, payouts waiting and a moderation queue. Everything is labelled sample and uses pretend money.</p></div>
        <div className="row"><button className="btn ghost" disabled={busy} onClick={() => run(async () => { const r = await api("/api/admin/demo", { body: { action: "load" } }); await reload(); return r; }, "Sample content added")}>Load</button>
          <button className="btn ghost" disabled={busy} onClick={() => run(async () => { await api("/api/admin/demo", { body: { action: "remove" } }); await reload(); }, "Sample content removed")}>Remove</button></div></div>
      <div className="panel row between wrap"><div><b>Settlement</b><p className="small muted">Pays creators, books revenue, expands campaigns, closes finished ones and releases held earnings. Runs on a schedule; run it now if needed.</p></div>
        <button className="btn ghost" disabled={busy} onClick={() => run(async () => { const r = await api("/api/admin/settle", { body: {} }); await reload(); return r; }, "Settlement complete")}>Run now</button></div>
    </div>
  );
}

function Campaigns() {
  const [status, setStatus] = useState("PENDING_REVIEW");
  const { data, reload } = useLoad(`/api/admin/campaigns?status=${status}`, [status]);
  const [reason, setReason] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const act = (id: string, action: string) => run(async () => { await api("/api/admin/campaigns", { body: { id, action, reason: reason[id] } }); await reload(); }, `Campaign ${action === "approve" ? "approved" : action === "reject" ? "rejected and refunded" : "paused"}`);
  return (
    <div className="stack">
      <div className="choice">{["PENDING_REVIEW", "ACTIVE", "PAUSED", "COMPLETED", "REJECTED"].map((s) => <button key={s} className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>{cap(s)}</button>)}</div>
      {!data ? <Loading /> : data.campaigns.length === 0 ? <div className="empty"><p>Nothing here.</p></div> : data.campaigns.map(({ c, business, verified, email, creatives }: any) => (
        <div key={c.id} className="panel stack">
          <div className="row between wrap"><div><b>{c.title}</b> <span className="small muted">by {business ?? email}{verified ? " (verified)" : ""}</span></div><StatusBadge s={c.status} /></div>
          <p className="small">{c.offerTitle} {c.offerDetails && <span className="muted">({c.offerDetails})</span>}</p>
          <p className="small muted">{verseName(c.scope)}{c.scope === "LOCAL" ? ` ${c.radiusKm} km` : ""}, budget {inr(c.mediaBudget + c.creatorBudget + c.rewardBudget)}, button: {cap(c.ctaType)}{c.ctaUrl ? ` → ${c.ctaUrl}` : ""}</p>
          {creatives.length > 0 ? <div className="row" style={{ overflowX: "auto" }}>{creatives.map((p: any) => <a key={p.id} href={`/p/${p.id}`} target="_blank" style={{ width: 70, height: 110, borderRadius: 6, overflow: "hidden", background: "var(--night-2)", flex: "none" }}>{p.thumbnailUrl && <img src={p.thumbnailUrl} alt={p.caption} style={{ width: "100%", height: "100%", objectFit: "cover" }} />}</a>)}</div> : <p className="small notice warn">No creative uploaded yet.</p>}
          {c.status === "PENDING_REVIEW" && (<>
            <input className="input" placeholder="Reason if rejecting (sent to advertiser)" value={reason[c.id] ?? ""} onChange={(e) => setReason({ ...reason, [c.id]: e.target.value })} />
            <div className="row"><button className="btn" disabled={busy} onClick={() => act(c.id, "approve")}>Approve</button><button className="btn ghost" disabled={busy} onClick={() => act(c.id, "reject")}>Reject and refund</button></div>
          </>)}
          {c.status === "ACTIVE" && <div><button className="btn ghost sm" disabled={busy} onClick={() => act(c.id, "pause")}>Pause</button></div>}
        </div>
      ))}
    </div>
  );
}

function Reports() {
  const { data, reload } = useLoad("/api/admin/reports");
  const { busy, run } = useAction();
  if (!data) return <Loading />;
  if (!data.reports.length) return <div className="empty"><h3>No open reports</h3></div>;
  return (
    <div className="list">{data.reports.map(({ r, post, reporter }: any) => (
      <div key={r.id} className="row wrap">
        <a href={`/p/${post.id}`} target="_blank" style={{ width: 48, height: 72, borderRadius: 6, overflow: "hidden", background: "var(--night-2)", flex: "none" }}>{post.thumbnailUrl && <img src={post.thumbnailUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}</a>
        <div className="grow"><b>{cap(r.reason)}</b>{post.isSponsored && <span className="badge deal" style={{ marginLeft: 6 }}>Ad</span>}<p className="small muted">@{reporter}, {ago(r.createdAt)}. {r.details}</p><p className="small">{post.caption}</p></div>
        <button className="btn danger sm" disabled={busy} onClick={() => run(async () => { await api("/api/admin/reports", { body: { id: r.id, action: "remove_post" } }); await reload(); }, "Post removed")}>Remove post</button>
        <button className="btn ghost sm" disabled={busy} onClick={() => run(async () => { await api("/api/admin/reports", { body: { id: r.id, action: "dismiss" } }); await reload(); })}>Dismiss</button>
      </div>
    ))}</div>
  );
}

function Withdrawals() {
  const { data, reload } = useLoad("/api/admin/withdrawals");
  const [ref, setRef] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  if (!data) return <Loading />;
  const act = (id: string, action: string) => run(async () => { await api("/api/admin/withdrawals", { body: { id, action, payoutRef: ref[id] } }); await reload(); }, `Withdrawal ${action === "paid" ? "marked paid" : action + "d"}`);
  if (!data.withdrawals.length) return <div className="empty"><h3>No withdrawals yet</h3></div>;
  return (
    <div className="scroll-x panel" style={{ padding: 0 }}><table className="t"><thead><tr><th>User</th><th>To</th><th>Amount</th><th>Requested</th><th>Status</th><th /></tr></thead><tbody>
      {data.withdrawals.map(({ w, user, flagged }: any) => (
        <tr key={w.id}>
          <td>@{user.handle}{flagged && <span className="badge bad" style={{ marginLeft: 6 }}>Fraud alert</span>}<div className="tiny muted">{user.email}</div></td>
          <td className="small">{w.upiId ?? `${w.holderName}, ${w.accountMasked}, ${w.ifsc}`}</td>
          <td className="num">{inr(w.netAmount, true)}{w.tds ? <div className="tiny muted">TDS {inr(w.tds, true)}</div> : null}</td>
          <td className="small">{ago(w.createdAt)}</td>
          <td><StatusBadge s={w.status} />{w.payoutRef && <div className="tiny muted">{w.payoutRef}</div>}</td>
          <td><div className="row">
            {w.status === "REQUESTED" && <><button className="btn sm" disabled={busy} onClick={() => act(w.id, "approve")}>Approve</button><button className="btn ghost sm" disabled={busy} onClick={() => act(w.id, "reject")}>Reject</button></>}
            {w.status === "APPROVED" && <><input className="input" style={{ height: 34, width: 140 }} placeholder="UTR / reference" value={ref[w.id] ?? ""} onChange={(e) => setRef({ ...ref, [w.id]: e.target.value })} /><button className="btn sm" disabled={busy || !ref[w.id]} onClick={() => act(w.id, "paid")}>Mark paid</button></>}
          </div></td>
        </tr>
      ))}</tbody></table></div>
  );
}

function Fraud() {
  const { data, reload } = useLoad("/api/admin/fraud");
  const { busy, run } = useAction();
  if (!data) return <Loading />;
  const KIND: Record<string, string> = { device_burst: "One device sending events too fast", ip_cluster: "Many accounts tapping one campaign from one network", new_account_click: "Brand-new account tapping ads" };
  return (
    <div className="stack-lg">
      {data.blockedLast7d.length > 0 && <div className="stats">{data.blockedLast7d.map((r: any) => <div key={r.reason}><b>{compact(r.n)}</b><span>{cap(String(r.reason))}</span></div>)}</div>}
      <p className="small muted">Blocked events are stored but never billed, ranked or paid out. Confirming an alert suspends the user and cancels their earnings still in review.</p>
      {data.alerts.length === 0 ? <div className="empty"><h3>No fraud alerts</h3></div> : (
        <div className="list">{data.alerts.map((a: any) => (
          <div key={a.id} className="row wrap">
            <div className="grow"><b>{KIND[a.kind] ?? a.kind}</b> <span className={`badge ${a.severity >= 3 ? "bad" : "deal"}`}>Severity {a.severity}</span>
              <p className="tiny muted">{ago(a.createdAt)}. {JSON.stringify(a.details)}{a.userId ? ` user ${a.userId}` : ""}{a.campaignId ? ` campaign ${a.campaignId}` : ""}</p></div>
            {a.status === "OPEN" ? <div className="row">
              <button className="btn danger sm" disabled={busy} onClick={() => run(async () => { await api("/api/admin/fraud", { body: { id: a.id, action: "confirm" } }); await reload(); }, "Confirmed")}>Confirm fraud</button>
              <button className="btn ghost sm" disabled={busy} onClick={() => run(async () => { await api("/api/admin/fraud", { body: { id: a.id, action: "dismiss" } }); await reload(); })}>Dismiss</button>
            </div> : <StatusBadge s={a.status} />}
          </div>
        ))}</div>
      )}
    </div>
  );
}

function Users({ super: isSuper }: { super: boolean }) {
  const [q, setQ] = useState("");
  const { data, reload } = useLoad(`/api/admin/users?q=${encodeURIComponent(q)}`, [q]);
  const { busy, run } = useAction();
  const upd = (body: object) => run(async () => { await api("/api/admin/users", { body }); await reload(); }, "Updated");
  return (
    <div className="stack">
      <input className="input" placeholder="Search email, handle or name" value={q} onChange={(e) => setQ(e.target.value)} />
      {!data ? <Loading /> : (
        <div className="scroll-x panel" style={{ padding: 0 }}><table className="t"><thead><tr><th>User</th><th>Type</th><th>City</th><th>Joined</th><th>Status</th><th /></tr></thead><tbody>
          {data.users.map((u: any) => (
            <tr key={u.id}>
              <td><a href={`/u/${u.handle}`}>@{u.handle}</a><div className="tiny muted">{u.email}</div></td>
              <td className="small">{[u.isAdvertiser && (u.business?.name ?? "Business"), u.isCreator && "Creator", u.adminRole !== "NONE" && cap(u.adminRole)].filter(Boolean).join(", ") || "Viewer"}</td>
              <td className="small">{u.city ?? ""}</td>
              <td className="small">{ago(u.createdAt)}</td>
              <td><StatusBadge s={u.status} /></td>
              <td><div className="row">
                {u.status === "ACTIVE" ? <button className="btn ghost sm" disabled={busy} onClick={() => upd({ id: u.id, status: "SUSPENDED" })}>Suspend</button> : <button className="btn ghost sm" disabled={busy} onClick={() => upd({ id: u.id, status: "ACTIVE" })}>Restore</button>}
                {u.business && <button className="btn ghost sm" disabled={busy} onClick={() => upd({ id: u.id, verifyBusiness: !u.business.verified })}>{u.business.verified ? "Unverify" : "Verify business"}</button>}
                {isSuper && <select className="input" style={{ height: 34, width: 130 }} value={u.adminRole} onChange={(e) => upd({ id: u.id, adminRole: e.target.value })} aria-label="Admin role">{["NONE", "MODERATOR", "ADMIN", "SUPERADMIN"].map((r) => <option key={r} value={r}>{r === "NONE" ? "No admin" : cap(r)}</option>)}</select>}
              </div></td>
            </tr>
          ))}</tbody></table></div>
      )}
    </div>
  );
}

const SETTING_LABELS: Record<string, [string, string]> = {
  creatorFeePct: ["Creator marketplace fee", "%"], rewardFeePct: ["Cashback pool fee", "%"], gstPct: ["GST on top-ups", "%"], tdsPct: ["TDS on payouts", "%"],
  minWithdrawal: ["Minimum withdrawal", "paise"], earningHoldDays: ["Fraud-review hold", "days"], defaultCpm: ["Price per 1,000 views", "paise"],
  testAudienceImpressions: ["Test audience per new post", "views"], expansionEngagementThreshold: ["Engagement needed to expand", "ratio"],
  frequencyCapPerDay: ["Max times one person sees an ad per day", ""], maxPerAuthorPerPage: ["Max posts per account per feed page", ""],
  referralRewardPaise: ["Referral reward", "paise"], minCampaignBudget: ["Minimum campaign budget", "paise"],
};
function Settings() {
  const { data, reload } = useLoad("/api/admin/settings");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  if (!data) return <Loading />;
  const save = () => run(async () => { await api("/api/admin/settings", { body: Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, Number(v)])) }); setDraft({}); await reload(); }, "Settings saved");
  return (
    <div className="stack">
      <div className="list">{Object.entries(data.settings).map(([k, v]) => (
        <div key={k} className="row between wrap">
          <div><b className="small">{SETTING_LABELS[k]?.[0] ?? k}</b><p className="tiny muted">Default {String(data.defaults[k])} {SETTING_LABELS[k]?.[1]}</p></div>
          <input className="input num" style={{ width: 140, height: 38 }} value={draft[k] ?? String(v)} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
        </div>
      ))}</div>
      <button className="btn" disabled={busy || !Object.keys(draft).length} onClick={save}>Save settings</button>
    </div>
  );
}

function Audit() {
  const { data } = useLoad("/api/admin/audit");
  if (!data) return <Loading />;
  return <div className="list">{data.logs.map((l: any) => <div key={l.id} className="small"><b>{l.action}</b> <span className="muted">{l.target ?? ""}, {ago(l.createdAt)}{l.actorId ? `, by ${l.actorId}` : ""}</span></div>)}</div>;
}
