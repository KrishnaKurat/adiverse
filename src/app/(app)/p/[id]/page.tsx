"use client";
import { use, useState } from "react";
import { useLoad, Loading, ErrorState } from "@/components/ui";
import { FeedSlide } from "@/components/FeedSlide";

// Shareable link for a single post or campaign ad.
export default function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error } = useLoad(`/api/posts/${id}`);
  const [muted, setMuted] = useState(true);
  if (error) return <main className="page"><ErrorState message={error} /></main>;
  if (!data) return <Loading />;
  return (
    <div className="feed">
      <div className="feed-top"><a href="/feed" className="btn sm" style={{ background: "rgba(255,255,255,.16)" }}>Open the feed</a></div>
      {data.post.status !== "PUBLISHED" && <div className="notice warn" style={{ position: "absolute", top: 60, left: 12, right: 12, zIndex: 20 }}>Only you can see this. Status: {data.post.status.toLowerCase().replace("_", " ")}.</div>}
      <div className="feed-scroll"><FeedSlide item={data.post} active muted={muted} setMuted={setMuted} /></div>
    </div>
  );
}
