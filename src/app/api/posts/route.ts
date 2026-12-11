import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok, body, bad, forbidden } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { rateLimit } from "@/lib/redis";
import { finishUpload } from "@/lib/media";
import { CATEGORIES } from "@/lib/config";

const Input = z.object({
  uploads: z.array(z.string()).min(1, "add a video or at least one image").max(10),
  thumbnail: z.string().optional(), // a small JPEG frame the app grabs from the video
  durationSec: z.number().min(0).max(181, "videos can be up to 3 minutes").optional(),
  caption: z.string().max(2200).default(""),
  category: z.enum(CATEGORIES as [string, ...string[]]),
  campaignId: z.string().optional(),
});

export const POST = route(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`post:${u.id}`, 30, 3600);
  const d = await body(req, Input);
  const hashtags = Array.from(new Set((d.caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((h) => h.slice(1).toLowerCase()))).slice(0, 15);

  let isSponsored = false, asSubmission = false;
  let campaign: typeof schema.campaigns.$inferSelect | undefined;
  if (d.campaignId) {
    campaign = await db.query.campaigns.findFirst({ where: eq(schema.campaigns.id, d.campaignId) });
    if (!campaign) throw bad("Campaign not found.");
    if (campaign.advertiserId === u.id) isSponsored = true;
    else {
      const app = await db.query.applications.findFirst({ where: and(eq(schema.applications.campaignId, campaign.id), eq(schema.applications.creatorId, u.id)) });
      if (app?.status !== "APPROVED") throw forbidden("You need an approved application before submitting to this campaign.");
      if (["COMPLETED", "REJECTED"].includes(campaign.status)) throw bad("This campaign has ended.");
      isSponsored = true; asSubmission = true;
    }
  }

  const files = [];
  for (const id of d.uploads) files.push(await finishUpload(u.id, id));
  const video = files.find((f) => f.meta.kind === "video");
  if (video && files.length > 1) throw bad("Post one video, or up to 10 images — not both.");
  const thumb = d.thumbnail ? (await finishUpload(u.id, d.thumbnail, "image")).url : video ? null : files[0].url;

  const loc = campaign?.centerLat != null
    ? { lat: campaign.centerLat, lng: campaign.centerLng, city: campaign.cities[0] ?? u.city, state: campaign.states[0] ?? u.state }
    : { lat: u.lat, lng: u.lng, city: u.city, state: u.state };
  const [p] = await db.insert(schema.posts).values({
    authorId: u.id, caption: d.caption, hashtags, category: d.category, isSponsored, campaignId: campaign?.id ?? null, ...loc, country: u.country,
    type: video ? "VIDEO" : files.length > 1 ? "CAROUSEL" : "IMAGE",
    mediaUrls: files.map((f) => f.url), thumbnailUrl: thumb, durationSec: video ? d.durationSec ?? null : null,
    status: asSubmission ? "PENDING_REVIEW" : "PUBLISHED",
  }).returning();
  if (asSubmission) await db.insert(schema.submissions).values({ campaignId: campaign!.id, creatorId: u.id, postId: p.id });
  return ok({ post: p }, 201);
});
