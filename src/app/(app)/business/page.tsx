"use client";
import { RequireLogin, useApp, useLoad, Loading, StatusBadge, inr, daysLeft, verseName } from "@/components/ui";

export default function Business() { return <RequireLogin><Inner /></RequireLogin>; }

function Inner() {
  const { me } = useApp();
  const { data } = useLoad("/api/campaigns");
  if (!me!.user.isAdvertiser) return (
    <main className="page narrow"><div className="empty"><h3>Set up your business first</h3><p>Add your business details to start advertising. It takes a minute.</p><a className="btn" style={{ marginTop: 14 }} href="/me">Add business details</a></div></main>
  );
  if (!data) return <Loading />;
  const live = data.campaigns.filter((c: any) => c.status === "ACTIVE");
  const spent = data.campaigns.reduce((a: number, c: any) => a + Math.ceil(c.mediaSpent) + c.creatorSpent + c.rewardSpent, 0);
  return (
    <main className="page stack-lg">
      <div className="page-head">
        <div><h1>{me!.business?.name ?? "Business"}</h1><p className="muted">{me!.business?.verified ? "Verified business" : "Verification pending"}</p></div>
        <a className="btn deal" href="/business/new">New campaign</a>
      </div>
      <div className="stats">
        <div><b>{inr(me!.wallet.balance)}</b><span>Wallet</span></div>
        <div><b>{live.length}</b><span>Live campaigns</span></div>
        <div><b>{inr(spent)}</b><span>Spent so far</span></div>
      </div>
      {me!.wallet.balance < 50000 && <p className="notice row between wrap"><span>Add money to your wallet to launch a campaign. Minimum budget is ₹500.</span><a className="btn sm" href="/wallet">Add money</a></p>}
      {data.campaigns.length === 0 ? (
        <div className="panel empty"><h3>Your first campaign takes about 3 minutes</h3><p>Tell us your budget and area in one sentence and we&apos;ll set it up for you.</p><a className="btn deal" style={{ marginTop: 14 }} href="/business/new">Plan my first campaign</a></div>
      ) : (
        <div className="list">{data.campaigns.map((c: any) => {
          const total = c.mediaBudget + c.creatorBudget + c.rewardBudget;
          const used = Math.ceil(c.mediaSpent) + c.creatorSpent + c.rewardSpent;
          return (
            <a key={c.id} href={`/business/${c.id}`} style={{ display: "block", textDecoration: "none" }}>
              <div className="row between"><b>{c.title}</b><StatusBadge s={c.status} /></div>
              <p className="small muted" style={{ margin: "4px 0 8px" }}>{verseName(c.scope)}{c.scope === "LOCAL" ? `, ${c.radiusKm} km` : c.cities[0] ? `, ${c.cities.join(", ")}` : ""}. {c.status === "ACTIVE" ? `${daysLeft(c.endAt)} days left.` : ""} {inr(used)} of {inr(total)} used.</p>
              <div className="bar"><i style={{ width: `${Math.min(100, (used / Math.max(1, total)) * 100)}%` }} /></div>
            </a>
          );
        })}</div>
      )}
    </main>
  );
}
