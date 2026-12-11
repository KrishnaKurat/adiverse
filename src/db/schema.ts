// Adiverse data model (Drizzle ORM, PostgreSQL).
// Money is integer paise (₹1 = 100 paise) unless noted.
import { createId } from "@paralleldrive/cuid2";
import {
  pgTable, pgEnum, text, integer, boolean, doublePrecision, timestamp, jsonb,
  bigint, index, uniqueIndex, primaryKey,
} from "drizzle-orm/pg-core";

const id = () => text("id").primaryKey().$defaultFn(() => createId());
const now = (n: string) => timestamp(n, { withTimezone: true }).notNull().defaultNow();
const strArr = (n: string) => text(n).array().notNull().default([]);

export const adminRole = pgEnum("admin_role", ["NONE", "MODERATOR", "ADMIN", "SUPERADMIN"]);
export const userStatus = pgEnum("user_status", ["ACTIVE", "SUSPENDED", "DELETED"]);
export const verse = pgEnum("verse", ["LOCAL", "CITY", "STATE", "INDIA", "GLOBAL"]);
export const postType = pgEnum("post_type", ["VIDEO", "IMAGE", "CAROUSEL"]);
export const postStatus = pgEnum("post_status", ["PROCESSING", "PENDING_REVIEW", "PUBLISHED", "REJECTED", "REMOVED", "FAILED"]);
export const campaignStatus = pgEnum("campaign_status", ["DRAFT", "PENDING_REVIEW", "ACTIVE", "PAUSED", "COMPLETED", "REJECTED"]);
export const objective = pgEnum("objective", ["AWARENESS", "TRAFFIC", "FOOT_TRAFFIC", "CONVERSIONS"]);
export const ctaType = pgEnum("cta_type", ["CLAIM_DEAL", "SHOP", "WEBSITE", "WHATSAPP"]);
export const creatorModel = pgEnum("creator_model", ["FIXED", "CPM", "CPC", "CPA"]);
export const applicationStatus = pgEnum("application_status", ["APPLIED", "APPROVED", "REJECTED"]);
export const submissionStatus = pgEnum("submission_status", ["PENDING", "APPROVED", "REJECTED"]);
export const eventType = pgEnum("event_type", ["IMPRESSION", "VIEW", "COMPLETE", "CLICK", "SHARE", "CLAIM", "REDEEM"]);
export const claimStatus = pgEnum("claim_status", ["CLAIMED", "REDEEMED", "EXPIRED"]);
export const ledgerType = pgEnum("ledger_type", [
  "TOPUP", "CAMPAIGN_HOLD", "CAMPAIGN_REFUND", "CREATOR_EARNING", "VIEWER_REWARD", "REFERRAL_REWARD",
  "PLATFORM_FEE", "MEDIA_REVENUE", "WITHDRAWAL", "WITHDRAWAL_REVERSAL", "ADJUSTMENT",
]);
export const paymentStatus = pgEnum("payment_status", ["CREATED", "PAID", "FAILED", "REFUNDED"]);
export const withdrawalStatus = pgEnum("withdrawal_status", ["REQUESTED", "APPROVED", "PAID", "REJECTED"]);
export const reportStatus = pgEnum("report_status", ["OPEN", "RESOLVED", "DISMISSED"]);
export const alertStatus = pgEnum("alert_status", ["OPEN", "CONFIRMED", "DISMISSED"]);

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  phone: text("phone"),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  handle: text("handle").notNull().unique(),
  bio: text("bio").notNull().default(""),
  avatarUrl: text("avatar_url"),
  isCreator: boolean("is_creator").notNull().default(false),
  isAdvertiser: boolean("is_advertiser").notNull().default(false),
  adminRole: adminRole("admin_role").notNull().default("NONE"),
  status: userStatus("status").notNull().default("ACTIVE"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  city: text("city"),
  state: text("state"),
  country: text("country").notNull().default("IN"),
  localRadiusKm: integer("local_radius_km").notNull().default(10),
  defaultVerse: verse("default_verse").notNull().default("LOCAL"),
  verseStates: strArr("verse_states"),
  interests: strArr("interests"),
  language: text("language").notNull().default("en"),
  birthYear: integer("birth_year"),
  referralCode: text("referral_code").notNull().unique(),
  referredById: text("referred_by_id"),
  personalizedAds: boolean("personalized_ads").notNull().default(true),
  createdAt: now("created_at"),
  lastActiveAt: now("last_active_at"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const businesses = pgTable("businesses", {
  id: id(),
  userId: text("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  category: text("category").notNull(),
  website: text("website"),
  whatsapp: text("whatsapp"),
  address: text("address"),
  city: text("city"),
  state: text("state"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  gstin: text("gstin"),
  verified: boolean("verified").notNull().default(false),
  createdAt: now("created_at"),
});

export const campaigns = pgTable("campaigns", {
  id: id(),
  advertiserId: text("advertiser_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  objective: objective("objective").notNull().default("FOOT_TRAFFIC"),
  category: text("category").notNull().default("general"),
  offerTitle: text("offer_title").notNull().default(""),
  offerDetails: text("offer_details").notNull().default(""),
  ctaType: ctaType("cta_type").notNull().default("CLAIM_DEAL"),
  ctaUrl: text("cta_url"),
  whatsapp: text("whatsapp"),
  scope: verse("scope").notNull().default("LOCAL"),
  maxScope: verse("max_scope").notNull().default("LOCAL"),
  allowExpansion: boolean("allow_expansion").notNull().default(false),
  expansionStage: integer("expansion_stage").notNull().default(0),
  centerLat: doublePrecision("center_lat"),
  centerLng: doublePrecision("center_lng"),
  radiusKm: doublePrecision("radius_km").notNull().default(5),
  cities: strArr("cities"),
  states: strArr("states"),
  countries: text("countries").array().notNull().default(["IN"]),
  ageMin: integer("age_min"),
  ageMax: integer("age_max"),
  interests: strArr("interests"),
  languages: strArr("languages"),
  mediaBudget: integer("media_budget").notNull().default(0),
  creatorBudget: integer("creator_budget").notNull().default(0),
  rewardBudget: integer("reward_budget").notNull().default(0),
  dailyCap: integer("daily_cap"),
  cpm: integer("cpm").notNull().default(4000),
  mediaSpent: doublePrecision("media_spent").notNull().default(0),
  creatorSpent: integer("creator_spent").notNull().default(0),
  rewardSpent: integer("reward_spent").notNull().default(0),
  feesCharged: integer("fees_charged").notNull().default(0),
  openToCreators: boolean("open_to_creators").notNull().default(false),
  brief: text("brief").notNull().default(""),
  creatorModel: creatorModel("creator_model").notNull().default("CPM"),
  creatorRate: integer("creator_rate").notNull().default(0),
  maxCreators: integer("max_creators").notNull().default(20),
  rewardPerRedeem: integer("reward_per_redeem").notNull().default(0),
  startAt: now("start_at"),
  endAt: timestamp("end_at", { withTimezone: true }).notNull(),
  status: campaignStatus("status").notNull().default("DRAFT"),
  rejectionReason: text("rejection_reason"),
  settledAt: timestamp("settled_at", { withTimezone: true }),
  createdAt: now("created_at"),
}, (t) => [index("campaigns_status_idx").on(t.status)]);

export const posts = pgTable("posts", {
  id: id(),
  authorId: text("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: postType("type").notNull().default("VIDEO"),
  caption: text("caption").notNull().default(""),
  hashtags: strArr("hashtags"),
  category: text("category").notNull().default("general"),
  mediaUrls: strArr("media_urls"),
  thumbnailUrl: text("thumbnail_url"),
  durationSec: doublePrecision("duration_sec"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  city: text("city"),
  state: text("state"),
  country: text("country").notNull().default("IN"),
  isSponsored: boolean("is_sponsored").notNull().default(false),
  campaignId: text("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
  status: postStatus("status").notNull().default("PROCESSING"),
  qualityScore: doublePrecision("quality_score").notNull().default(0.5),
  impressions: integer("impressions").notNull().default(0),
  views: integer("views").notNull().default(0),
  completions: integer("completions").notNull().default(0),
  watchMsTotal: bigint("watch_ms_total", { mode: "number" }).notNull().default(0),
  likeCount: integer("like_count").notNull().default(0),
  commentCount: integer("comment_count").notNull().default(0),
  shareCount: integer("share_count").notNull().default(0),
  saveCount: integer("save_count").notNull().default(0),
  clickCount: integer("click_count").notNull().default(0),
  claimCount: integer("claim_count").notNull().default(0),
  redeemCount: integer("redeem_count").notNull().default(0),
  createdAt: now("created_at"),
}, (t) => [
  index("posts_status_created_idx").on(t.status, t.createdAt),
  index("posts_campaign_idx").on(t.campaignId),
  index("posts_author_idx").on(t.authorId),
]);

export const applications = pgTable("creator_applications", {
  id: id(),
  campaignId: text("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  creatorId: text("creator_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  pitch: text("pitch").notNull().default(""),
  status: applicationStatus("status").notNull().default("APPLIED"),
  createdAt: now("created_at"),
}, (t) => [uniqueIndex("applications_unique").on(t.campaignId, t.creatorId)]);

export const submissions = pgTable("submissions", {
  id: id(),
  campaignId: text("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  creatorId: text("creator_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  postId: text("post_id").notNull().unique().references(() => posts.id, { onDelete: "cascade" }),
  status: submissionStatus("status").notNull().default("PENDING"),
  feedback: text("feedback"),
  earnedGross: integer("earned_gross").notNull().default(0),
  fixedPaid: boolean("fixed_paid").notNull().default(false),
  createdAt: now("created_at"),
});

export const likes = pgTable("likes", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  postId: text("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
  createdAt: now("created_at"),
}, (t) => [primaryKey({ columns: [t.userId, t.postId] })]);

export const saves = pgTable("saves", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  postId: text("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
  createdAt: now("created_at"),
}, (t) => [primaryKey({ columns: [t.userId, t.postId] })]);

export const follows = pgTable("follows", {
  followerId: text("follower_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  followingId: text("following_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: now("created_at"),
}, (t) => [primaryKey({ columns: [t.followerId, t.followingId] })]);

export const comments = pgTable("comments", {
  id: id(),
  postId: text("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  hidden: boolean("hidden").notNull().default(false),
  createdAt: now("created_at"),
}, (t) => [index("comments_post_idx").on(t.postId, t.createdAt)]);

// Raw engagement log. Only valid=true rows count for billing, ranking and payouts.
export const events = pgTable("events", {
  id: id(),
  type: eventType("type").notNull(),
  postId: text("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
  campaignId: text("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
  userId: text("user_id"),
  deviceHash: text("device_hash").notNull(),
  ipHash: text("ip_hash").notNull(),
  watchMs: integer("watch_ms").notNull().default(0),
  valid: boolean("valid").notNull().default(true),
  fraudReason: text("fraud_reason"),
  settled: boolean("settled").notNull().default(false),
  createdAt: now("created_at"),
}, (t) => [
  index("events_post_type_idx").on(t.postId, t.type, t.createdAt),
  index("events_campaign_idx").on(t.campaignId, t.type, t.valid, t.settled),
  index("events_user_post_idx").on(t.userId, t.postId, t.type, t.createdAt),
  index("events_ip_idx").on(t.ipHash, t.createdAt),
]);

export const claims = pgTable("claims", {
  id: id(),
  code: text("code").notNull().unique(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  campaignId: text("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  postId: text("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
  status: claimStatus("status").notNull().default("CLAIMED"),
  rewardPaid: integer("reward_paid").notNull().default(0),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
  createdAt: now("created_at"),
}, (t) => [uniqueIndex("claims_user_campaign").on(t.userId, t.campaignId)]);

export const wallets = pgTable("wallets", {
  id: id(),
  userId: text("user_id").unique().references(() => users.id, { onDelete: "set null" }),
  kind: text("kind").notNull().default("USER"), // USER | PLATFORM
  balance: integer("balance").notNull().default(0),
  pending: integer("pending").notNull().default(0),
  createdAt: now("created_at"),
});

export const ledger = pgTable("ledger_entries", {
  id: id(),
  walletId: text("wallet_id").notNull().references(() => wallets.id, { onDelete: "cascade" }),
  type: ledgerType("type").notNull(),
  amount: integer("amount").notNull(),
  balanceAfter: integer("balance_after").notNull(),
  refType: text("ref_type"),
  refId: text("ref_id"),
  description: text("description").notNull(),
  createdAt: now("created_at"),
}, (t) => [index("ledger_wallet_idx").on(t.walletId, t.createdAt)]);

export const pendingEarnings = pgTable("pending_earnings", {
  id: id(),
  walletId: text("wallet_id").notNull().references(() => wallets.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  type: ledgerType("type").notNull(),
  refType: text("ref_type"),
  refId: text("ref_id"),
  description: text("description").notNull(),
  releaseAt: timestamp("release_at", { withTimezone: true }).notNull(),
  released: boolean("released").notNull().default(false),
  voided: boolean("voided").notNull().default(false),
  createdAt: now("created_at"),
}, (t) => [index("pending_release_idx").on(t.released, t.releaseAt)]);

export const payments = pgTable("payments", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  providerOrderId: text("provider_order_id").unique(),
  providerPaymentId: text("provider_payment_id"),
  amount: integer("amount").notNull(),
  gst: integer("gst").notNull().default(0),
  total: integer("total").notNull(),
  status: paymentStatus("status").notNull().default("CREATED"),
  createdAt: now("created_at"),
});

export const withdrawals = pgTable("withdrawals", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  tds: integer("tds").notNull().default(0),
  netAmount: integer("net_amount").notNull(),
  method: text("method").notNull(),
  upiId: text("upi_id"),
  accountMasked: text("account_masked"),
  ifsc: text("ifsc"),
  holderName: text("holder_name"),
  status: withdrawalStatus("status").notNull().default("REQUESTED"),
  adminNote: text("admin_note"),
  payoutRef: text("payout_ref"),
  createdAt: now("created_at"),
  updatedAt: now("updated_at"),
});

export const reports = pgTable("reports", {
  id: id(),
  reporterId: text("reporter_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  postId: text("post_id").notNull().references(() => posts.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  details: text("details").notNull().default(""),
  status: reportStatus("status").notNull().default("OPEN"),
  createdAt: now("created_at"),
});

export const fraudAlerts = pgTable("fraud_alerts", {
  id: id(),
  kind: text("kind").notNull(),
  userId: text("user_id"),
  campaignId: text("campaign_id"),
  postId: text("post_id"),
  severity: integer("severity").notNull().default(1),
  details: jsonb("details").notNull(),
  status: alertStatus("status").notNull().default("OPEN"),
  createdAt: now("created_at"),
});

export const auditLogs = pgTable("audit_logs", {
  id: id(),
  actorId: text("actor_id"),
  action: text("action").notNull(),
  target: text("target"),
  meta: jsonb("meta"),
  createdAt: now("created_at"),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});
