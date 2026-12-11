"use client";
import { useState } from "react";
import { api, useApp, useAction, useLoad, RequireLogin, Loading, Sheet, StatusBadge, inr, ago } from "@/components/ui";

export default function Wallet() { return <RequireLogin><WalletInner /></RequireLogin>; }

const LABEL: Record<string, string> = {
  TOPUP: "Added money", CAMPAIGN_HOLD: "Campaign budget reserved", CAMPAIGN_REFUND: "Unused budget returned", CREATOR_EARNING: "Creator earnings",
  VIEWER_REWARD: "Cashback", REFERRAL_REWARD: "Referral reward", WITHDRAWAL: "Withdrawal", WITHDRAWAL_REVERSAL: "Withdrawal returned", ADJUSTMENT: "Adjustment",
};
function loadRazorpay(): Promise<any> {
  return new Promise((res, rej) => {
    if ((window as any).Razorpay) return res((window as any).Razorpay);
    const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => res((window as any).Razorpay); s.onerror = () => rej(new Error("Couldn't load Razorpay checkout."));
    document.body.appendChild(s);
  });
}

function WalletInner() {
  const { me, refresh, toast } = useApp();
  const { data, reload } = useLoad("/api/wallet");
  const [sheet, setSheet] = useState<null | "add" | "out">(null);
  const [amount, setAmount] = useState("1000");
  const [w, setW] = useState({ method: "UPI", amount: "", upiId: "", accountNo: "", ifsc: "", holderName: "" });
  const { busy, run } = useAction();
  if (!data) return <Loading />;
  const gst = Math.round(Number(amount || 0) * data.rules.gstPct) / 100;

  const add = () => run(async () => {
    const r = await api("/api/wallet/topup", { body: { amount: Number(amount) } });
    if (r.mode === "test") { toast(`Test credit of ${inr(r.credited)} added`); }
    else {
      const Rzp = await loadRazorpay();
      await new Promise<void>((resolve, reject) => {
        const rz = new Rzp({
          key: r.keyId, order_id: r.orderId, amount: r.total, currency: "INR", name: "Adiverse", description: "Wallet top-up",
          prefill: { name: r.name, email: r.email }, theme: { color: "#6D4AFF" },
          handler: async (resp: any) => { try { await api("/api/wallet/verify", { body: { orderId: resp.razorpay_order_id, paymentId: resp.razorpay_payment_id, signature: resp.razorpay_signature } }); toast(`${inr(r.amount)} added to your wallet`); resolve(); } catch (e) { reject(e); } },
          modal: { ondismiss: () => reject(new Error("Payment cancelled.")) },
        });
        rz.open();
      });
    }
    setSheet(null); await Promise.all([reload(), refresh()]);
  });
  const withdraw = () => run(async () => {
    await api("/api/wallet/withdraw", { body: w.method === "UPI" ? { method: "UPI", amount: Number(w.amount), upiId: w.upiId } : { method: "BANK", amount: Number(w.amount), accountNo: w.accountNo, ifsc: w.ifsc, holderName: w.holderName } });
    setSheet(null); await Promise.all([reload(), refresh()]);
  }, "Withdrawal requested. Payouts usually arrive within 2 working days.");

  return (
    <main className="page narrow stack-lg">
      <div className="page-head"><h1>Wallet</h1></div>
      <div className="stats">
        <div><b>{inr(data.wallet.balance, true)}</b><span>Available</span></div>
        <div><b>{inr(data.wallet.pending, true)}</b><span>In review ({data.rules.holdDays} days)</span></div>
      </div>
      <div className="row wrap">
        {me!.user.isAdvertiser && <button className="btn" onClick={() => setSheet("add")}>Add money</button>}
        <button className="btn ghost" onClick={() => setSheet("out")} disabled={data.wallet.balance < data.rules.minWithdrawal}>Withdraw</button>
      </div>
      {data.payments.testMode && <p className="notice warn small">Payments are in test mode: top-ups add pretend money for trying the app. Add Razorpay keys to take real payments.</p>}
      {!data.payments.razorpay && !data.payments.testMode && me!.user.isAdvertiser && <p className="notice small">Online payments aren&apos;t set up yet.</p>}

      {data.holds.filter((h: any) => !h.released && !h.voided).length > 0 && (
        <section><h3 style={{ marginBottom: 10 }}>Earnings in review</h3>
          <div className="list">{data.holds.filter((h: any) => !h.released && !h.voided).map((h: any) => (
            <div key={h.id} className="row between"><div><b className="small">{h.description}</b><p className="tiny muted">Clears {new Date(h.releaseAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</p></div><b className="num">{inr(h.amount, true)}</b></div>
          ))}</div>
          <p className="tiny faint" style={{ marginTop: 6 }}>We hold earnings briefly to check for fake views and bots before they can be withdrawn.</p>
        </section>
      )}

      {data.withdrawals.length > 0 && (
        <section><h3 style={{ marginBottom: 10 }}>Withdrawals</h3>
          <div className="list">{data.withdrawals.map((x: any) => (
            <div key={x.id} className="row between"><div><b className="small">{x.upiId ?? `Bank ${x.accountMasked}`}</b><p className="tiny muted">{ago(x.createdAt)}{x.tds ? `, TDS ${inr(x.tds, true)}` : ""}{x.payoutRef ? `, ref ${x.payoutRef}` : ""}</p></div>
              <div className="row"><b className="num">{inr(x.netAmount, true)}</b><StatusBadge s={x.status} /></div></div>
          ))}</div>
        </section>
      )}

      <section><h3 style={{ marginBottom: 10 }}>History</h3>
        {data.entries.length === 0 ? <div className="empty"><p>No transactions yet.</p></div> : (
          <div className="list">{data.entries.map((e: any) => (
            <div key={e.id} className="row between">
              <div className="grow"><b className="small">{LABEL[e.type] ?? e.type}</b><p className="tiny muted">{e.description.split(/: | · /).slice(-1)[0]}, {ago(e.createdAt)}</p></div>
              <b className="num" style={{ color: e.amount > 0 ? "var(--leaf)" : undefined }}>{e.amount > 0 ? "+" : "−"}{inr(Math.abs(e.amount), true)}</b>
            </div>
          ))}</div>
        )}
      </section>

      <Sheet open={sheet === "add"} onClose={() => setSheet(null)} title="Add money">
        <div className="stack">
          <label className="field"><span>Amount (₹)</span><input className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} /></label>
          <div className="choice">{[500, 1000, 5000, 10000].map((a) => <button key={a} className="chip" aria-pressed={amount === String(a)} onClick={() => setAmount(String(a))}>₹{a.toLocaleString("en-IN")}</button>)}</div>
          <div className="list small">
            <div className="row between"><span>Added to wallet</span><b>₹{Number(amount || 0).toLocaleString("en-IN")}</b></div>
            <div className="row between"><span>GST ({data.rules.gstPct}%)</span><span>₹{gst.toLocaleString("en-IN")}</span></div>
            <div className="row between"><b>You pay</b><b>₹{(Number(amount || 0) + gst).toLocaleString("en-IN")}</b></div>
          </div>
          <p className="tiny muted">Pay with UPI, card, net banking or wallet via Razorpay. A GST invoice is issued for every top-up.</p>
          <button className="btn block" disabled={busy || Number(amount) < 100} onClick={add}>{data.payments.testMode ? "Add test money" : `Pay ₹${(Number(amount || 0) + gst).toLocaleString("en-IN")}`}</button>
        </div>
      </Sheet>
      <Sheet open={sheet === "out"} onClose={() => setSheet(null)} title="Withdraw">
        <div className="stack">
          <p className="small muted">Available: {inr(data.wallet.balance, true)}. Minimum {inr(data.rules.minWithdrawal)}.{data.rules.tdsPct ? ` TDS of ${data.rules.tdsPct}% is deducted where applicable.` : ""}</p>
          <label className="field"><span>Amount (₹)</span><input className="input" inputMode="decimal" value={w.amount} onChange={(e) => setW({ ...w, amount: e.target.value })} /></label>
          <div className="choice">{["UPI", "BANK"].map((m) => <button key={m} className="chip" aria-pressed={w.method === m} onClick={() => setW({ ...w, method: m })}>{m === "UPI" ? "UPI" : "Bank account"}</button>)}</div>
          {w.method === "UPI" ? <label className="field"><span>UPI ID</span><input className="input" value={w.upiId} onChange={(e) => setW({ ...w, upiId: e.target.value })} placeholder="name@okaxis" /></label> : (<>
            <label className="field"><span>Account holder name</span><input className="input" value={w.holderName} onChange={(e) => setW({ ...w, holderName: e.target.value })} /></label>
            <label className="field"><span>Account number</span><input className="input" inputMode="numeric" value={w.accountNo} onChange={(e) => setW({ ...w, accountNo: e.target.value.replace(/\D/g, "") })} /></label>
            <label className="field"><span>IFSC</span><input className="input" value={w.ifsc} onChange={(e) => setW({ ...w, ifsc: e.target.value.toUpperCase() })} /></label>
          </>)}
          <button className="btn block" disabled={busy || !w.amount} onClick={withdraw}>Request withdrawal</button>
        </div>
      </Sheet>
    </main>
  );
}
