import { runSettlement } from "@/lib/settle";

// Called every 10 minutes by the Netlify scheduled function (netlify/functions/settle.mts).
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("x-cron-secret") !== secret) return new Response("Forbidden", { status: 403 });
  return Response.json(await runSettlement());
}
