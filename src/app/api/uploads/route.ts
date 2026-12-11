import { z } from "zod";
import { route, ok, body } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { rateLimit } from "@/lib/redis";
import { startUpload, CHUNK } from "@/lib/media";

// Step 1 of an upload: reserve an id. The client then PUTs ≤4 MB chunks to /api/uploads/{id}/{n}.
export const POST = route(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`upload:${u.id}`, 60, 3600);
  const d = await body(req, z.object({ type: z.string().max(40), size: z.number().int().positive() }));
  const m = await startUpload(u.id, d.type, d.size);
  return ok({ id: m.id, chunkSize: CHUNK, chunks: m.chunks }, 201);
});
