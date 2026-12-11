"use client";
import { use, useState } from "react";
import { api, Avatar, Loading, ErrorState, useLoad, useApp, compact, Icon } from "@/components/ui";

export default function Profile({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = use(params);
  const { me, toast } = useApp();
  const { data, error, reload } = useLoad(`/api/users/${handle}`);
  const [following, setFollowing] = useState<boolean | null>(null);
  if (error) return <main className="page"><ErrorState message={error} /></main>;
  if (!data) return <Loading />;
  const p = data.profile, b = data.business;
  const isF = following ?? data.isFollowing;
  const follow = async () => {
    if (!me) return toast("Sign in to follow.", true);
    try { const r = await api(`/api/users/${handle}`, { body: {} }); setFollowing(r.following); } catch (e: any) { toast(e.message, true); }
  };
  return (
    <main className="page">
      <div className="row" style={{ alignItems: "flex-start", gap: 18, marginBottom: 20 }}>
        <Avatar name={b?.name ?? p.name} url={p.avatarUrl} size={84} />
        <div className="grow stack">
          <div><h1 style={{ fontSize: 28 }}>{b?.name ?? p.name}{b?.verified && <span style={{ color: "var(--marigold)", marginLeft: 6 }} title="Verified business"><Icon name="check" /></span>}</h1>
            <p className="muted">@{p.handle}{p.city ? `, ${p.city}` : ""}</p></div>
          <div className="row wrap small">
            {p.isAdvertiser && <span className="badge deal">Business</span>}
            {p.isCreator && <span className="badge">Creator</span>}
            {data.campaignsDone > 0 && <span className="badge ok">{data.campaignsDone} brand videos</span>}
            <span className="muted">{compact(data.followers)} followers</span>
          </div>
          {p.bio && <p>{p.bio}</p>}
          <div className="row wrap">
            {data.isMe ? <a className="btn ghost sm" href="/me">Edit profile</a> : <button className={`btn sm${isF ? " ghost" : ""}`} onClick={follow}>{isF ? "Following" : "Follow"}</button>}
            {b?.whatsapp && <a className="btn ghost sm" href={`https://wa.me/${b.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener">WhatsApp</a>}
            {b?.website && <a className="btn ghost sm" href={b.website} target="_blank" rel="noopener">Website</a>}
          </div>
        </div>
      </div>
      <p className="tiny faint" style={{ marginBottom: 14 }}>Followers are for keeping up with people. They don&apos;t change who sees anyone&apos;s posts or ads on Adiverse.</p>
      {data.posts.length === 0 ? <div className="empty"><h3>No posts yet</h3>{data.isMe && <a className="btn" style={{ marginTop: 12 }} href="/create">Post your first video</a>}</div> : (
        <div className="thumbs">{data.posts.map((x: any) => (
          <a key={x.id} href={`/p/${x.id}`} aria-label={x.caption || "Post"}>{x.thumbnailUrl && <img src={x.thumbnailUrl} alt="" loading="lazy" />}<span className="tag">{x.isSponsored ? "Sponsored, " : ""}{compact(x.views)} views</span></a>
        ))}</div>
      )}
      <button hidden onClick={reload} />
    </main>
  );
}
