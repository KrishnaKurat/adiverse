# Adiverse

Advertising-first social video app for India. Tagline: "No followers needed. Just reach."
Viewers scroll short videos of local deals; businesses target by radius or region (the "Verses":
Local → City → State → India → Global); creators earn per verified result with no follower minimum.
Positioning: "the best deals near you, in short videos", not a new social network.

Live: https://adverse1.netlify.app (Netlify project `adverse1`, team krishna-kumar-zghumag,
account kkrkrishna7777@gmail.com). Pushes to `main` auto-deploy.

## Stack
- Next.js 15 (App Router) + TypeScript, plain CSS design system in `src/app/globals.css`
- PostgreSQL via Drizzle ORM (`src/db/schema.ts`, migrations in `drizzle/`). Production DB: Neon project
  `damp-silence-34277906` ("adiverse-us", region aws-us-east-2, next to Netlify functions in Ohio).
  The older Singapore project `super-bread-32489638` is unused.
- Media: Netlify Blobs in production, local disk otherwise (`src/lib/media.ts`); uploads go in 4 MB chunks
  (`/api/uploads`), served with range requests from `/api/media/[id]`. No server-side transcoding.
- Settlement job (`src/lib/settle.ts`) runs every 10 min via `netlify/functions/settle.mts` → `/api/cron/settle`.
- Redis optional (rate limits fall back to in-memory).

## Key files
- `src/lib/feed.ts` ranking + Verse targeting. Never use follower count for distribution.
- `src/lib/events.ts` engagement tracking + anti-fraud (dedupe, self-engagement, bursts, IP clusters).
- `src/lib/wallet.ts` ledger: every balance change writes a ledger entry in a locked transaction.
- `src/lib/campaigns.ts` validation + honest reach estimates (ranges, never guarantees).
- `src/lib/demo.ts` sample dataset (Admin → Overview → Sample content → Load/Remove).
- `src/app/api/**` REST API (cookie or Bearer auth, so a native app can reuse it).

## Money rules
Paise integers everywhere. Advertiser budget = 3 pots: media (platform revenue, CPM), creators
(15% fee), cashback (10% fee). Unused budget refunds on campaign end. Earnings sit in a review hold
(`earningHoldDays`) before withdrawal. All rates are admin settings (`src/lib/config.ts`).

## Environment (Netlify)
DATABASE_URL, JWT_SECRET, CRON_SECRET, ADMIN_EMAILS (auto super admin), PAYMENTS_TEST_MODE + DEMO_MODE
(pretend top-ups; turn off before launch), DEMO_PASSWORD (sample accounts sign-in), RAZORPAY_* (not set yet).

## Commands
- `npm run dev` / `npm run build`
- `npx tsx scripts/migrate.ts` apply migrations; `npm run db:generate` after schema changes
- `npm test` = 73-step end-to-end API test (needs dev server + local Postgres)
- `npx tsx scripts/make-admin.ts <email> SUPERADMIN`

## Open items
- Play Store app: wrap the PWA as a Trusted Web Activity (Bubblewrap) or Capacitor; needs a Google Play
  developer account and `/.well-known/assetlinks.json`.
- Razorpay keys, RazorpayX payouts, PDF GST invoices, TDS section confirmation with a CA.
- Legal pages (/terms, /privacy, /ad-policy) are drafts.
- iPhone HEVC videos may not play on some Android devices (no transcoding yet).
