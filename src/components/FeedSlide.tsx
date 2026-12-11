"use client";
import { useEffect, useRef, useState } from "react";
import { api, Avatar, Icon, Sheet, useApp, useAction, compact, ago, daysLeft, inr } from "./ui";

export type Item = any;

function track(id: string, type: string, watchMs?: number) {
  api(`/api/posts/${id}/event`, { body: { type, watchMs } }).catch(() => {});
}

export function FeedSlide({ item, active, muted, setMuted }: { item: Item; active: boolean; muted: boolean; setMuted: (m: boolean) => void }) {
  const { me, toast } = useApp();
  const vid = useRef<HTMLVideoElement>(null);
  const [liked, setLiked] = useState(item.liked), [saved, setSaved] = useState(item.saved);
  const [likes, setLikes] = useState(item.stats.likes);
  const [sheet, setSheet] = useState<null | "comments" | "why" | "report" | "code" | "more">(null);
  const [code, setCode] = useState<string | null>(item.campaign?.claimedCode ?? null);
  const [slideIdx, setSlideIdx] = useState(0);
  const sent = useRef({ imp: false, view: false, done: false });
  const watchStart = useRef(0);
  const { busy, run } = useAction();

  // Impression after the post has been on screen for 1 second; view after 2s of real playback.
  useEffect(() => {
    if (!active) { vid.current?.pause(); return; }
    const t = setTimeout(() => { if (!sent.current.imp) { sent.current.imp = true; track(item.id, "IMPRESSION"); } }, 1000);
    let viewT: ReturnType<typeof setTimeout> | undefined;
    if (vid.current) {
      vid.current.currentTime = 0; watchStart.current = Date.now();
      vid.current.play().catch(() => { setMuted(true); vid.current!.muted = true; vid.current!.play().catch(() => {}); });
      viewT = setTimeout(() => { if (!sent.current.view) { sent.current.view = true; track(item.id, "VIEW", Date.now() - watchStart.current); } }, 2200);
    } else {
      viewT = setTimeout(() => { if (!sent.current.view) { sent.current.view = true; track(item.id, "VIEW", 3000); } }, 3000);
    }
    return () => { clearTimeout(t); clearTimeout(viewT); };
  }, [active, item.id, setMuted]);

  const onEnded = () => {
    if (!sent.current.done) { sent.current.done = true; track(item.id, "COMPLETE", Date.now() - watchStart.current); }
    vid.current?.play().catch(() => {});
  };
  const needLogin = () => { if (!me) { toast("Sign in to do that.", true); return true; } return false; };

  const like = async () => {
    if (needLogin()) return;
    setLiked(!liked); setLikes(likes + (liked ? -1 : 1));
    try { await api(`/api/posts/${item.id}/like`, { body: {} }); } catch { setLiked(liked); setLikes(likes); }
  };
  const save = async () => {
    if (needLogin()) return;
    setSaved(!saved);
    try { await api(`/api/posts/${item.id}/save`, { body: {} }); toast(saved ? "Removed from saved" : "Saved"); } catch { setSaved(saved); }
  };
  const share = async () => {
    const url = `${location.origin}/p/${item.id}`;
    track(item.id, "SHARE");
    try {
      if (navigator.share) await navigator.share({ title: item.campaign?.offerTitle || "Adiverse", text: item.caption.slice(0, 100), url });
      else { await navigator.clipboard.writeText(url); toast("Link copied"); }
    } catch { /* cancelled */ }
  };
  const cta = async () => {
    const c = item.campaign;
    if (c.ctaType === "CLAIM_DEAL") {
      if (needLogin()) return;
      if (code) { setSheet("code"); return; }
      await run(async () => { const r = await api(`/api/posts/${item.id}/claim`, { body: {} }); setCode(r.code); setSheet("code"); track(item.id, "CLICK"); });
      return;
    }
    track(item.id, "CLICK");
    const href = c.ctaType === "WHATSAPP" ? `https://wa.me/${String(c.whatsapp).replace(/\D/g, "")}?text=${encodeURIComponent(`Hi! I saw your offer on Adiverse: ${c.offerTitle || c.title}`)}` : c.ctaUrl;
    if (href) window.open(href, "_blank", "noopener");
  };
  const ctaLabel = { CLAIM_DEAL: code ? "Show code" : "Claim deal", SHOP: "Shop now", WEBSITE: "Visit", WHATSAPP: "WhatsApp" }[item.campaign?.ctaType as string] ?? "Open";
  const media = item.mediaUrls as string[];

  return (
    <section className="slide" aria-label={`${item.isSponsored ? "Sponsored post" : "Post"} by ${item.business?.name ?? item.author.name}`}>
      <div className="media">
        {item.thumbnailUrl && <div className="blur" style={{ backgroundImage: `url(${item.thumbnailUrl})` }} />}
        {item.type === "VIDEO" ? (
          <video ref={vid} src={media[0]} poster={item.thumbnailUrl ?? undefined} playsInline muted={muted} preload={active ? "auto" : "metadata"} onEnded={onEnded}
            onClick={() => (vid.current?.paused ? vid.current.play() : vid.current?.pause())} style={{ position: "relative" }} />
        ) : (
          <div style={{ position: "relative", width: "100%", height: "100%", display: "grid", placeItems: "center" }}
            onClick={() => media.length > 1 && setSlideIdx((slideIdx + 1) % media.length)}>
            <img src={media[slideIdx]} alt={item.caption.slice(0, 120) || "Post image"} />
            {media.length > 1 && <div style={{ position: "absolute", top: 110, display: "flex", gap: 5 }}>{media.map((_, i) => <i key={i} style={{ width: 6, height: 6, borderRadius: 3, background: i === slideIdx ? "#fff" : "rgba(255,255,255,.4)" }} />)}</div>}
          </div>
        )}
      </div>
      <div className="shade" />
      {item.type === "VIDEO" && active && (
        <div className="sound"><button className="icon-btn" onClick={() => setMuted(!muted)} aria-label={muted ? "Unmute" : "Mute"}><Icon name={muted ? "mute" : "volume"} size={20} /></button></div>
      )}

      <div className="rail">
        <button onClick={like} aria-pressed={liked} aria-label="Like"><span className="disc"><Icon name="heart" fill={liked} /></span>{compact(likes)}</button>
        <button onClick={() => setSheet("comments")} aria-label="Comments"><span className="disc"><Icon name="chat" /></span>{compact(item.stats.comments)}</button>
        <button onClick={save} aria-pressed={false} aria-label={saved ? "Unsave" : "Save"}><span className="disc" style={saved ? { background: "#fff", color: "#16123a" } : undefined}><Icon name="bookmark" fill={saved} /></span>Save</button>
        <button onClick={share} aria-label="Share"><span className="disc"><Icon name="share" /></span>Share</button>
        <button onClick={() => setSheet("more")} aria-label="More options"><span className="disc" style={{ fontSize: 20, fontWeight: 800 }}>···</span></button>
      </div>

      <div className="caption">
        <div className="who">
          <a href={`/u/${item.author.handle}`} className="row" style={{ gap: 8 }}>
            <Avatar name={item.business?.name ?? item.author.name} url={item.author.avatarUrl} size={34} />
            <span>{item.business?.name ?? item.author.name}</span>
          </a>
          {item.business?.verified && <span title="Verified business" style={{ color: "var(--marigold)" }}><Icon name="check" size={16} /></span>}
          {item.isSponsored && <span className="sponsored">Sponsored</span>}
        </div>
        {item.caption && <p className="text">{item.caption}</p>}
        <p className="tiny" style={{ opacity: .75, marginTop: 4 }}>{[item.city, ago(item.createdAt)].filter(Boolean).join(", ")}</p>
        {item.campaign && (
          <div className="offer">
            <div className="grow">
              <div className="t">{item.campaign.offerTitle || item.campaign.title}</div>
              <div className="s">
                {item.campaign.rewardPerRedeem > 0 ? `+ ${inr(item.campaign.rewardPerRedeem)} cashback when you redeem. ` : ""}
                Ends in {daysLeft(item.campaign.endAt)} days
              </div>
            </div>
            <button className="btn deal sm" onClick={cta} disabled={busy}>{ctaLabel}</button>
          </div>
        )}
        {item.why?.length > 0 && <button className="why" onClick={() => setSheet("why")}>Why am I seeing this?</button>}
      </div>

      <Comments open={sheet === "comments"} onClose={() => setSheet(null)} id={item.id} />
      <Sheet open={sheet === "why"} onClose={() => setSheet(null)} title="Why you're seeing this">
        <ul className="stack" style={{ paddingLeft: 18, margin: 0 }}>{item.why?.map((w: string) => <li key={w}>{w}</li>)}</ul>
        <p className="small muted" style={{ marginTop: 16 }}>Adiverse never ranks posts by follower count. Ads only reach people inside the area the business chose. You can turn off interest-based ads in Profile → Privacy.</p>
      </Sheet>
      <Sheet open={sheet === "code"} onClose={() => setSheet(null)} title="Your deal code">
        <div className="stack">
          <p>{item.campaign?.offerTitle}</p>
          <div className="code" aria-label={`Code ${code}`}>{code}</div>
          <p className="small muted">Show this code at {item.business?.name ?? "the business"}. They&apos;ll enter it to confirm your visit{item.campaign?.rewardPerRedeem > 0 ? ` and your ${inr(item.campaign.rewardPerRedeem)} cashback lands in your wallet` : ""}. Find it anytime in Campaigns → My deals.</p>
        </div>
      </Sheet>
      <Sheet open={sheet === "more"} onClose={() => setSheet(null)} title="Options">
        <div className="stack">
          <button className="btn ghost block" onClick={() => setSheet("report")}><Icon name="flag" size={18} />{item.isSponsored ? "Report this ad" : "Report this post"}</button>
          <a className="btn ghost block" href={`/u/${item.author.handle}`}>View profile</a>
        </div>
      </Sheet>
      <Report open={sheet === "report"} onClose={() => setSheet(null)} id={item.id} sponsored={item.isSponsored} />
    </section>
  );
}

function Comments({ open, onClose, id }: { open: boolean; onClose: () => void; id: string }) {
  const { me } = useApp();
  const [list, setList] = useState<any[] | null>(null);
  const [text, setText] = useState("");
  const { busy, run } = useAction();
  useEffect(() => { if (open) api(`/api/posts/${id}/comments`).then((r) => setList(r.comments)).catch(() => setList([])); }, [open, id]);
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => { const r = await api(`/api/posts/${id}/comments`, { body: { text } }); setList([r.comment, ...(list ?? [])]); setText(""); });
  };
  return (
    <Sheet open={open} onClose={onClose} title="Comments">
      {me ? (
        <form onSubmit={send} className="row" style={{ marginBottom: 16 }}>
          <input className="input grow" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a comment" maxLength={500} aria-label="Comment" />
          <button className="btn" disabled={busy || !text.trim()}>Post</button>
        </form>
      ) : <p className="notice" style={{ marginBottom: 16 }}><a href="/login">Sign in</a> to comment.</p>}
      {list === null ? <p className="muted">Loading…</p> : list.length === 0 ? <p className="muted">No comments yet. Start the conversation.</p> : (
        <div className="stack">{list.map((c) => (
          <div key={c.id} className="row" style={{ alignItems: "flex-start" }}>
            <Avatar name={c.user.name} url={c.user.avatarUrl} size={32} />
            <div><b className="small">{c.user.handle}</b> <span className="tiny faint">{ago(c.createdAt)}</span><p>{c.text}</p></div>
          </div>
        ))}</div>
      )}
    </Sheet>
  );
}

const REASONS = [
  ["misleading", "Misleading or false claims"], ["scam", "Scam or fraud"], ["not_labelled_ad", "Paid promotion not labelled"],
  ["inappropriate", "Inappropriate content"], ["spam", "Spam"], ["other", "Something else"],
] as const;
function Report({ open, onClose, id, sponsored }: { open: boolean; onClose: () => void; id: string; sponsored: boolean }) {
  const [reason, setReason] = useState<string>("");
  const { busy, run } = useAction();
  return (
    <Sheet open={open} onClose={onClose} title={sponsored ? "Report ad" : "Report post"}>
      <div className="stack">
        <div className="role-pick">{REASONS.map(([k, l]) => <button key={k} aria-pressed={reason === k} onClick={() => setReason(k)}><b>{l}</b></button>)}</div>
        <button className="btn block" disabled={!reason || busy} onClick={() => run(() => api(`/api/posts/${id}/report`, { body: { reason } }), "Thanks — our team will review it.").then((ok) => ok && onClose())}>Send report</button>
      </div>
    </Sheet>
  );
}
