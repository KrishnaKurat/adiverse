// Media storage. Two interchangeable backends:
//   • Netlify Blobs (used automatically on Netlify, region ap-southeast-1 = closest to India)
//   • Local disk under STORAGE_DIR (Docker / VPS)
// Files are uploaded in ≤4 MB chunks so they pass serverless request limits, and served back
// with HTTP range support so videos stream in ≤4 MB pieces.
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { createId } from "@paralleldrive/cuid2";
import { bad, forbidden, notFound } from "./http";

export const CHUNK = 4 * 1024 * 1024;
const MAX_VIDEO = 100 * 1024 * 1024, MAX_IMAGE = 10 * 1024 * 1024;
const onNetlify = () => !!(process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT || process.env.STORAGE === "blobs");

type Backend = { get(key: string): Promise<Buffer | null>; set(key: string, data: Buffer): Promise<void> };
let backend: Backend | null = null;
async function store(): Promise<Backend> {
  if (backend) return backend;
  if (onNetlify()) {
    const { getStore } = await import("@netlify/blobs");
    const s = getStore({ name: "media", region: "ap-southeast-1", consistency: "strong" });
    backend = {
      async get(key) { const v = await s.get(key, { type: "arrayBuffer" }); return v ? Buffer.from(v) : null; },
      async set(key, data) { await s.set(key, new Uint8Array(data).buffer as ArrayBuffer); },
    };
  } else {
    const root = path.resolve(process.env.STORAGE_DIR ?? "./storage");
    const full = (k: string) => {
      const p = path.join(root, path.normalize(k).replace(/^(\.\.[/\\])+/, ""));
      if (!p.startsWith(root + path.sep)) throw notFound();
      return p;
    };
    backend = {
      async get(key) { try { return await readFile(full(key)); } catch { return null; } },
      async set(key, data) { const p = full(key); await mkdir(path.dirname(p), { recursive: true }); await writeFile(p, data); },
    };
  }
  return backend;
}

export type UploadMeta = { id: string; userId: string; kind: "video" | "image"; type: string; size: number; chunks: number; done?: boolean; createdAt: number };
const metaKey = (id: string) => `u/${id}/meta.json`;
const chunkKey = (id: string, n: number) => `u/${id}/${n}`;
const VALID_ID = /^[a-z0-9]{20,32}$/;

export async function getMeta(id: string): Promise<UploadMeta | null> {
  if (!VALID_ID.test(id)) return null;
  const b = await (await store()).get(metaKey(id));
  return b ? JSON.parse(b.toString()) : null;
}

const TYPES: Record<string, "video" | "image"> = { "video/mp4": "video", "video/quicktime": "video", "video/webm": "video", "image/jpeg": "image", "image/png": "image", "image/webp": "image" };

export async function startUpload(userId: string, type: string, size: number) {
  const kind = TYPES[type];
  if (!kind) throw bad("Unsupported file. Use MP4, MOV, WEBM, JPG, PNG or WEBP.");
  if (kind === "video" && size > MAX_VIDEO) throw bad("Videos can be up to 100 MB. Trim it or record at 720p.");
  if (kind === "image" && size > MAX_IMAGE) throw bad("Images can be up to 10 MB.");
  if (size <= 0) throw bad("That file is empty.");
  const meta: UploadMeta = { id: createId(), userId, kind, type: type === "video/quicktime" ? "video/mp4" : type, size, chunks: Math.ceil(size / CHUNK), createdAt: Date.now() };
  await (await store()).set(metaKey(meta.id), Buffer.from(JSON.stringify(meta)));
  return meta;
}

function sniff(buf: Buffer, kind: "video" | "image") {
  const h = buf.subarray(0, 16);
  const isImg = (h[0] === 0xff && h[1] === 0xd8) || h.subarray(1, 4).toString() === "PNG" || (h.subarray(0, 4).toString() === "RIFF" && h.subarray(8, 12).toString() === "WEBP");
  const isVid = h.subarray(4, 8).toString() === "ftyp" || (h[0] === 0x1a && h[1] === 0x45 && h[2] === 0xdf && h[3] === 0xa3);
  return kind === "image" ? isImg : isVid;
}

export async function putChunk(userId: string, id: string, n: number, data: Buffer) {
  const meta = await getMeta(id);
  if (!meta) throw notFound("Upload not found.");
  if (meta.userId !== userId) throw forbidden();
  if (meta.done) throw bad("This upload is already finished.");
  if (!Number.isInteger(n) || n < 0 || n >= meta.chunks) throw bad("Bad chunk number.");
  const expected = n === meta.chunks - 1 ? meta.size - n * CHUNK : CHUNK;
  if (data.length !== expected) throw bad(`Chunk ${n} should be ${expected} bytes.`);
  if (n === 0 && !sniff(data, meta.kind)) throw bad("This file doesn't look like a real video or image.");
  await (await store()).set(chunkKey(id, n), data);
}

/** Verifies every chunk arrived, then locks the upload. Returns the public URL. */
export async function finishUpload(userId: string, id: string, want?: "video" | "image") {
  const meta = await getMeta(id);
  if (!meta || meta.userId !== userId) throw bad("Upload not found.");
  if (want && meta.kind !== want) throw bad(`Expected a ${want}.`);
  if (!meta.done) {
    const s = await store();
    for (let n = 0; n < meta.chunks; n++) if (!(await s.get(chunkKey(id, n)))) throw bad("The upload didn't finish. Please try again.");
    meta.done = true;
    await s.set(metaKey(id), Buffer.from(JSON.stringify(meta)));
  }
  return { url: `/api/media/${id}`, meta };
}

/** Reads bytes [start, end] inclusive, fetching only the chunks needed. */
export async function readRange(meta: UploadMeta, start: number, end: number) {
  const s = await store();
  const parts: Buffer[] = [];
  for (let n = Math.floor(start / CHUNK); n <= Math.floor(end / CHUNK); n++) {
    const c = await s.get(chunkKey(meta.id, n));
    if (!c) throw notFound();
    const from = n === Math.floor(start / CHUNK) ? start - n * CHUNK : 0;
    const to = n === Math.floor(end / CHUNK) ? end - n * CHUNK + 1 : c.length;
    parts.push(c.subarray(from, to));
  }
  return Buffer.concat(parts);
}
