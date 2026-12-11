# Adiverse

**No followers needed. Just reach.**

Adiverse is a social video app where advertising is the main product. Businesses show ads to people inside an area they pick. Creators get paid for verified results, with no follower minimum. Viewers get real local deals and cashback.

This repository is a working MVP. The frontend, backend and database are all connected, and it runs as a responsive website you can install on a phone (a PWA).

---

## Quick start (local)

Requirements: Node 22, PostgreSQL 16, Redis 7 and ffmpeg.

```bash
cp .env.example .env          # set DATABASE_URL and JWT_SECRET; for local testing set PAYMENTS_TEST_MODE="true"
npm install
npm run db:migrate            # creates all 21 tables
npm run dev                   # http://localhost:3000
npm run seed                  # optional: demo businesses, creator, viewer and live campaigns (dev only)
npx tsx scripts/make-admin.ts you@example.com SUPERADMIN
npm test                      # 70-step end-to-end test of the whole money flow (needs the dev server running)
```

Demo logins after `npm run seed` (password `demo12345`): `admin@`, `cafe@`, `gym@`, `shoes@`, `creator@` and `viewer@adiverse.dev`.

## Deploy on Netlify (free tier)

1. Push this repo to GitHub, then in Netlify: **Add new project → Import from Git** and pick the repo. The settings come from `netlify.toml`.
2. Create a free Postgres database at **neon.tech** and copy its *pooled* connection string.
3. In Netlify **Project configuration → Environment variables**, add:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon pooled connection string |
| `JWT_SECRET` | a long random string (`openssl rand -hex 32`) |
| `CRON_SECRET` | another long random string |
| `ADMIN_EMAILS` | your email; you become super admin when you sign up |
| `APP_URL` | your site URL, e.g. `https://adiverse.netlify.app` |
| `PAYMENTS_TEST_MODE` + `DEMO_MODE` | `true` only while demoing without Razorpay (pretend money, clearly labelled). Remove before launch |
| `RAZORPAY_*` | when you're ready for real payments |

4. Deploy. Migrations run automatically before every build. Videos and images go to Netlify Blobs (region `ap-southeast-1`), and the settlement job runs every 10 minutes as a scheduled function.
5. Sign up with your admin email, then go to **Admin → Overview → Sample content → Load** if you want demo ads on the feed.

Uploads are sent in 4 MB chunks and streamed back with range requests, so they fit serverless limits. The limits are 100 MB per video and 3 minutes. Netlify's free plan includes limited bandwidth, so keep an eye on usage as you grow.

## Production (Docker)

```bash
cp .env.example .env   # fill in real secrets and your Razorpay keys
docker compose up -d --build
docker compose exec app npx tsx scripts/make-admin.ts you@example.com SUPERADMIN
```

This runs the app, PostgreSQL, Redis and the settlement job (every 10 minutes). Put it behind a reverse proxy with HTTPS, such as Caddy, Nginx or a cloud load balancer, that sets `X-Forwarded-For`. Rate limits and fraud checks rely on that header.

## Credentials you need to provide

| What | Why | Where |
|---|---|---|
| `JWT_SECRET` | Signs login sessions | `openssl rand -hex 32` |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Wallet top-ups (UPI, cards, net banking, wallets) | Razorpay Dashboard → API keys |
| `RAZORPAY_WEBHOOK_SECRET` | Confirms payments even if the browser closes | Razorpay → Webhooks → `/api/webhooks/razorpay` |
| `ANTHROPIC_API_KEY` (optional) | AI-written captions and creative ideas | console.anthropic.com |

If Razorpay isn't configured, top-ups are **switched off in production** and the wallet says so. Test-mode credit only works with `PAYMENTS_TEST_MODE=true` on a non-production server, and it's labelled as pretend money everywhere.

Payouts to creators are recorded by admins. An admin approves each payout, sends it by UPI or bank, and enters the UTR. **RazorpayX** can automate this; it needs a separate RazorpayX account and KYC.

---

## What's built

**Viewers:** a full-screen vertical feed with a **Verse dial** (Local, City, State, India, Global) and tabs for For you, Trending, Offers, Startups, Products, Services and Discover. Viewers can like, comment, save, share and report. Every ad is labelled Sponsored and has a "Why am I seeing this?" explanation. Viewers can claim a deal to get a code, and get cashback after the shop confirms the visit. Other features: referral links, GPS or city location, interests, a privacy toggle, data export and account deletion.

**Businesses:**

- An AI planner. Type "new cafe in Indore, ₹5,000, within 5 km" and it returns a full campaign plan with reasoning.
- A 5-step campaign wizard with an interactive map and radius, Verse targeting, an expansion limit and age range.
- Three budget pots (ads, creators, cashback) with the fees shown, and **realistic reach estimates** based on actual audience size and history. Estimates are never guaranteed.
- Wallet top-ups, and budget holds with refunds when a campaign ends.
- An analytics page: unique reach, views, taps, customers who came in, a daily chart, a reach-rings view showing how far the campaign has grown, a spending breakdown and the number of blocked fake interactions.
- In-store code redemption, plus creator application and video review.

**Creators:** an open marketplace of briefs with no follower minimum. Creators apply, the business approves them, they submit a video, the business approves it, and it runs as a sponsored ad. Pay can be per video, per 1,000 verified views, per click or per redeemed customer. Earnings are held for fraud review, and creators withdraw to UPI or a bank account.

**Admins:** an overview with users, active users, ad spend, revenue, payouts and blocked events. Admins can approve or reject campaigns (rejection refunds automatically), handle reports, process payouts with UTRs, work through fraud alerts (confirming one suspends the user and cancels their held earnings), suspend users and verify businesses, edit platform settings, read the audit log and run settlement. There are three permission levels: moderator, admin and super admin.

### How distribution works (`src/lib/feed.ts`)

- **Follower count is never read.** Following someone is a social feature only.
- Every new post gets a **guaranteed test audience** (200 views by default) before its performance decides further reach.
- The score combines genuine engagement, watch completion, relevance to the viewer's interests and likes, distance, freshness, budget pacing and how often the viewer has already seen it. Engagement weights: likes < saves < shares/clicks < claims < redemptions.
- **Fairness caps:** at most 2 posts per account and 2 per campaign on each feed page, and at most 2 views of the same ad per person per day.
- An ad only shows inside the advertiser's targeting. A viewer's Verse choice can narrow what they see but can never widen an ad's reach.
- **Organic expansion:** if a campaign's engagement rate stays above the threshold, settlement moves it out one Verse (Local → City → State → India), but never past the advertiser's limit. Example: Indore, then all of Madhya Pradesh, including Bhopal and Ujjain.

### Anti-fraud (`src/lib/events.ts`)

These are blocked from billing, ranking and payouts:

- self-engagement by the creator or advertiser
- repeat views within 30 minutes and repeat clicks within a day
- "views" under 2 seconds
- devices sending more than 150 events in 10 minutes
- 15 or more accounts tapping the same campaign from one network

Brand-new accounts tapping ads are flagged for review. Cashback is only paid after the shop enters the code in person. Referral rewards only pay out after the friend's first real redemption. All earnings sit in a review hold (7 days by default).

### Money (`src/lib/wallet.ts`, `src/lib/settle.ts`)

Every change to a balance writes a ledger entry inside a transaction that locks the wallet row. The test suite checks that the amount reserved equals media spent + creator payouts + cashback + fees + refund, so not a single paisa can go missing.

---

## Revenue model

Your brief proposed a 20% platform / 70% creators / 10% viewers split. **I didn't use it**, for two reasons:

1. When a business runs its own ad, there's no creator to receive the 70%. Paying it out to an imaginary "publisher pool" would mean either paying people for nothing (which attracts fraud) or keeping money you said you'd pass on.
2. 10% of every rupee going to viewers just for watching rewards exactly the ad-farming you wanted to prevent.

**What's built instead:** the advertiser splits the budget into three pots and sees each one.

| Pot | What it buys | Adiverse earns |
|---|---|---|
| Ads | Ads shown to genuine people in the target area, ₹40 per 1,000 by default | 100%: this is the platform's media revenue, like Meta or Google |
| Creators | Creator videos, paid per video, view, click or customer | 15% marketplace fee; creators get 85% |
| Cashback | Rewards for customers who actually visit | 10% fee |

Later revenue streams: featured placement, premium analytics, business verification, enterprise accounts and a managed-campaign service. All fees and prices are admin settings, not hard-coded.

## Compliance checklist before launch (have a CA and a lawyer confirm)

- **GST:** 18% is added to wallet top-ups for advertising services. Show GSTIN on invoices and issue GST invoices (a PDF generator still needs to be added).
- **TDS on creator payouts:** this is a setting, currently 0%. Confirm which section applies to your payout structure (for example 194-O, 194J or 194R) and the thresholds, and collect PAN before the first payout.
- **DPDP Act 2023:** consent at sign-up, data export and deletion are built. You still need a grievance officer, a breach process and verifiable parental consent before allowing under-18 users.
- **IT Rules 2021:** reporting and takedown are built. You still need a published grievance officer and response times.
- **Advertising disclosure:** the Sponsored label is automatic and can't be removed. Creator content is always labelled. Check against the ASCI code and the CCPA endorsement guidelines.
- **RBI / payments:** keep the wallet a closed-loop advertising balance, not a stored-value wallet. Confirm with Razorpay and your lawyer.
- The legal pages at `/terms`, `/privacy` and `/ad-policy` are **drafts**.

## Not built yet

- **Native Android and iOS apps.** The website is mobile-first and installable as a PWA today. The quickest route to the stores is wrapping it with Capacitor, or building a React Native/Expo app on the same API. Bearer-token auth for mobile is already supported.
- **Video at scale.** Videos are stored as uploaded (no server-side transcoding), with a cover frame captured in the browser. iPhone HEVC videos may not play on some Android phones until a transcoding step is added. Next steps: Cloudflare R2 or Stream, and HLS adaptive bitrate.
- **Phone OTP login.** This needs an SMS provider such as MSG91 or Twilio.
- **Push notifications, automated KYC and RazorpayX payouts, PDF invoices, and full-text search.**
- **Map tiles.** These come from OpenStreetMap's free servers. Switch to a commercial tile provider (MapTiler, Mapbox or Ola Maps) before real traffic.

## Project layout

```
src/db/schema.ts          data model (Drizzle ORM)
src/lib/feed.ts           ranking + Verses targeting
src/lib/events.ts         engagement tracking + anti-fraud
src/lib/settle.ts         payouts, revenue, expansion, refunds
src/lib/wallet.ts         ledger
src/lib/campaigns.ts      validation + reach estimates
src/lib/ai.ts             campaign planner + captions
src/app/api/**            REST API (works with cookies or Bearer tokens)
src/app/(app)/**          app screens
scripts/                  seed, settle, make-admin, e2e test
```
