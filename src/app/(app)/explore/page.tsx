"use client";
import { useEffect, useState } from "react";
import { api, Avatar, Icon, Loading, compact } from "@/components/ui";

export default function Explore() {
  const [q, setQ] = useState("");
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    const t = setTimeout(() => api(`/api/explore?q=${encodeURIComponent(q)}`).then(setData).catch(() => setData({ posts: [], people: [], tags: [], campaigns: [] })), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <main className="page">
      <div className="row" style={{ marginBottom: 18 }}>
        <label className="grow" style={{ position: "relative" }}>
          <span className="sr">Search</span>
          <span style={{ position: "absolute", left: 14, top: 12, color: "var(--faint)" }}><Icon name="search" size={20} /></span>
          <input className="input" style={{ paddingLeft: 44 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search deals, places, creators, #tags" />
        </label>
      </div>
      {!data ? <Loading /> : (
        <div className="stack-lg">
          {!q && data.tags.length > 0 && (
            <div className="choice">{data.tags.map((t: any) => <button key={t.tag} className="chip" onClick={() => setQ("#" + t.tag)}>#{t.tag}</button>)}</div>
          )}
          {data.people.length > 0 && (
            <section><h3 style={{ marginBottom: 10 }}>People and businesses</h3>
              <div className="list">{data.people.map((p: any) => (
                <a key={p.handle} href={`/u/${p.handle}`} className="row" style={{ textDecoration: "none" }}>
                  <Avatar name={p.name} url={p.avatarUrl} /><div className="grow"><b>{p.name}</b><p className="small muted">@{p.handle}{p.city ? `, ${p.city}` : ""}</p></div>
                  {p.isAdvertiser && <span className="badge deal">Business</span>}{p.isCreator && <span className="badge">Creator</span>}
                </a>))}
              </div>
            </section>
          )}
          {data.campaigns.length > 0 && (
            <section><h3 style={{ marginBottom: 10 }}>{q ? "Matching deals" : "Live deals"}</h3>
              <div className="list">{data.campaigns.map((c: any) => (
                <div key={c.id} className="row">
                  <span className="badge deal">{c.category}</span>
                  <div className="grow"><b>{c.offerTitle || c.title}</b><p className="small muted">{c.business}{c.city ? `, ${c.city}` : ""}</p></div>
                </div>))}
              </div>
            </section>
          )}
          <section>
            <h3 style={{ marginBottom: 10 }}>{q ? "Posts" : "Trending this fortnight"}</h3>
            {data.posts.length === 0 ? <div className="empty"><h3>No posts found</h3><p>Try a city, a category like “cafe”, or a hashtag.</p></div> : (
              <div className="thumbs">{data.posts.map((p: any) => (
                <a key={p.id} href={`/p/${p.id}`} aria-label={p.caption || "Post"}>
                  {p.thumbnailUrl && <img src={p.thumbnailUrl} alt="" loading="lazy" />}
                  <span className="tag">{p.isSponsored ? "Ad, " : ""}{compact(p.views)} views</span>
                </a>))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
