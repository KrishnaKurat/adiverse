import { getMeta, readRange, CHUNK } from "@/lib/media";

// Streams uploaded media with HTTP range support. Each response is at most one 4 MB chunk,
// which keeps it under serverless response limits; browsers fetch videos in ranges anyway.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const meta = await getMeta((await params).id);
  if (!meta?.done) return new Response("Not found", { status: 404 });
  const headers: Record<string, string> = {
    "Content-Type": meta.type, "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable", "Netlify-CDN-Cache-Control": "public, max-age=31536000, immutable",
  };
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") ?? "");
  if (!m && meta.size <= CHUNK) {
    return new Response(new Uint8Array(await readRange(meta, 0, meta.size - 1)), { headers: { ...headers, "Content-Length": String(meta.size) } });
  }
  let start = m?.[1] ? parseInt(m[1]) : 0;
  let end = m?.[2] ? Math.min(parseInt(m[2]), meta.size - 1) : meta.size - 1;
  if (m && !m[1] && m[2]) { start = Math.max(0, meta.size - parseInt(m[2])); end = meta.size - 1; } // suffix range
  if (start >= meta.size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${meta.size}` } });
  end = Math.min(end, start + CHUNK - 1, (Math.floor(start / CHUNK) + 1) * CHUNK - 1); // stay inside one chunk
  const data = await readRange(meta, start, end);
  return new Response(new Uint8Array(data), { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${meta.size}`, "Content-Length": String(data.length) } });
}
