import { route, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { putChunk } from "@/lib/media";

export const PUT = route(async (req, { params }) => {
  const { id, n } = await params;
  const u = await requireUser(req);
  await putChunk(u.id, id, Number(n), Buffer.from(await req.arrayBuffer()));
  return ok({ ok: true });
});
