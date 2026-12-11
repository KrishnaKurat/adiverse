"use client";
import { useEffect, useMemo, useState } from "react";
import { api, RequireLogin, useApp, useAction, Icon, uploadFile, videoCover } from "@/components/ui";

const CATS = ["general", "cafe", "food", "fashion", "beauty", "fitness", "tech", "education", "services", "home", "travel", "events", "health", "auto", "finance", "startup"];

export default function Create() { return <RequireLogin><CreateInner /></RequireLogin>; }

function CreateInner() {
  const { me } = useApp();
  const [files, setFiles] = useState<File[]>([]);
  const [caption, setCaption] = useState("");
  const [category, setCategory] = useState(me?.business?.category ?? "general");
  const [campaignId, setCampaignId] = useState("");
  const [targets, setTargets] = useState<{ id: string; title: string; kind: string; offer: string }[]>([]);
  const [ideas, setIdeas] = useState<any>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const { busy, run } = useAction();

  useEffect(() => {
    const pre = new URLSearchParams(location.search).get("campaign");
    (async () => {
      const list: typeof targets = [];
      if (me?.user.isAdvertiser) (await api("/api/campaigns")).campaigns.filter((c: any) => !["COMPLETED", "REJECTED"].includes(c.status)).forEach((c: any) => list.push({ id: c.id, title: c.title, kind: "Your ad", offer: c.offerTitle }));
      if (me?.user.isCreator) (await api("/api/creator")).applications.filter((a: any) => a.a.status === "APPROVED" && !["COMPLETED", "REJECTED"].includes(a.campaign.status)).forEach((a: any) => list.push({ id: a.campaign.id, title: a.campaign.title, kind: "Creator brief", offer: "" }));
      setTargets(list);
      if (pre && list.some((t) => t.id === pre)) setCampaignId(pre);
    })().catch(() => {});
  }, [me]);

  const previews = useMemo(() => files.map((f) => ({ url: URL.createObjectURL(f), video: f.type.startsWith("video") })), [files]);
  const pick = (list: FileList | null) => {
    if (!list) return;
    const arr = Array.from(list);
    const vids = arr.filter((f) => f.type.startsWith("video"));
    setFiles(vids.length ? [vids[0]] : arr.slice(0, 10));
  };
  const target = targets.find((t) => t.id === campaignId);
  const suggest = () => run(async () => setIdeas(await api("/api/ai/caption", { body: { category, offer: target?.offer ?? "", business: me?.business?.name } })));
  const publish = () => run(async () => {
    setProgress(0);
    try {
      const total = files.reduce((a, f) => a + f.size, 0);
      let sent = 0;
      const ids: string[] = [];
      let thumbnail: string | undefined, durationSec: number | undefined;
      for (const f of files) {
        const type = f.type || (f.name.toLowerCase().endsWith(".mov") ? "video/quicktime" : "");
        if (type.startsWith("video")) {
          const cover = await videoCover(f);
          durationSec = cover.duration || undefined;
          if (durationSec && durationSec > 180) throw new Error("Videos can be up to 3 minutes. Please trim it.");
          if (cover.thumb) thumbnail = await uploadFile(cover.thumb, "image/jpeg");
        }
        ids.push(await uploadFile(f, type, (p) => setProgress((sent + p * f.size) / total)));
        sent += f.size;
      }
      await api("/api/posts", { body: { uploads: ids, thumbnail, durationSec, caption, category, campaignId: campaignId || undefined } });
      location.href = target?.kind === "Creator brief" ? "/creator" : target ? `/business/${campaignId}` : `/u/${me!.user.handle}`;
    } finally { setProgress(null); }
  }, target?.kind === "Creator brief" ? "Submitted for the brand's review" : "Posted");

  return (
    <main className="page narrow">
      <div className="page-head"><h1>Create</h1></div>
      <div className="stack-lg">
        <label className="panel" style={{ display: "block", cursor: "pointer", textAlign: "center", borderStyle: files.length ? "solid" : "dashed", borderWidth: 2 }}>
          <input type="file" accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp" multiple className="sr" onChange={(e) => pick(e.target.files)} />
          {files.length === 0 ? (
            <div style={{ padding: "28px 0" }}><Icon name="plus" size={32} /><p style={{ fontWeight: 700, marginTop: 8 }}>Add a vertical video or photos</p><p className="small muted">Video up to 3 minutes and 100 MB, or up to 10 photos. Record at 720p for faster uploads.</p></div>
          ) : (
            <div className="row" style={{ overflowX: "auto", justifyContent: files.length === 1 ? "center" : "flex-start" }}>
              {previews.map((p) => p.video ? <video key={p.url} src={p.url} muted playsInline controls style={{ height: 280, borderRadius: 10 }} /> : <img key={p.url} src={p.url} alt="" style={{ height: 200, borderRadius: 10 }} />)}
            </div>
          )}
        </label>

        {targets.length > 0 && (
          <label className="field"><span>Post for</span>
            <select className="input" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
              <option value="">My profile (not an ad)</option>
              {targets.map((t) => <option key={t.id} value={t.id}>{t.kind}: {t.title}</option>)}
            </select>
            <small>{target?.kind === "Creator brief" ? "The brand reviews it first. Once approved, it's shown as sponsored and you earn per verified result." : target ? "Shown as a sponsored ad to people in this campaign's area." : "A regular post on your profile."}</small>
          </label>
        )}
        <label className="field"><span>Category</span>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>{CATS.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}</select></label>
        <label className="field"><span>Caption</span>
          <textarea className="input" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={2200} placeholder="Say what it is, where, and why people should care. Add #hashtags." />
        </label>
        <div>
          <button className="btn ghost sm" onClick={suggest} disabled={busy}><Icon name="spark" size={16} />Suggest captions</button>
          {ideas && (
            <div className="stack" style={{ marginTop: 12 }}>
              {ideas.captions.map((c: string) => <button key={c} className="chip" style={{ height: "auto", padding: "10px 14px", whiteSpace: "normal", textAlign: "left", borderRadius: 12 }} onClick={() => setCaption(`${c}\n\n${ideas.hashtags.map((h: string) => "#" + h.replace(/^#/, "")).join(" ")}`)}>{c}</button>)}
              <p className="tiny faint">{ideas.source === "claude" ? "Written by AI. Check it before posting." : "Starter templates. Connect an AI key in settings for custom suggestions."}</p>
            </div>
          )}
        </div>
        <button className="btn block" disabled={busy || files.length === 0} onClick={publish}>{progress != null ? `Uploading ${Math.round(progress * 100)}%` : busy ? "Working…" : target?.kind === "Creator brief" ? "Submit to brand" : "Publish"}</button>
      </div>
    </main>
  );
}
