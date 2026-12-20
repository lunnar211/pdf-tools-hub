# Backend stack — PDF Tools Hub (2026-12-20 audit)

Env-gated only; no secrets in code/chat. Owner pastes keys in Vercel.

## Already live in code
- Paddle Billing (merchant of record): checkout + webhook, env-gated
  (`PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `PADDLE_PRICE_ID`,
  `PADDLE_ENV`).
- Vercel Analytics, consent-gated (`components/analytics-gate.tsx`).
- Prisma + Supabase Postgres (shared DB with AI Studio); tools work
  as guest tools when `DATABASE_URL` is unset.

## Cloudflare Turnstile — deferred with reason
No public form/abuse surface needs it today: tools run client-side,
auth is Supabase. If a support/contact form or bot abuse appears,
copy AI Studio's pattern (`lib/turnstile.ts` + widget, env
`TURNSTILE_SECRET_KEY` + `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, owner
creates the Cloudflare widget). R2/Workers AI: files are processed
in-browser; no server storage/AI need.

## Dodo Payments — deferred
Paddle already covers worldwide MoR checkout; second MoR = duplicate
webhook/plan-sync. Dodo (Nepal accepted, per-sale fees) is wired in
LeadsForceGen; reuse that pattern only if Paddle fails the owner.

## PostHog — deferred (no duplicate analytics)
Vercel Analytics already counts traffic consent-gated. Add PostHog
only for product funnels later, privacy-safe pageview-only pattern
from LeadsForceGen (`NEXT_PUBLIC_POSTHOG_KEY`/`_HOST`).

## Neon — option documented, not switched
Shared Supabase Postgres with AI Studio + Supabase Auth; Neon cannot
replace Auth and switching affects both sites. If migrating: Neon
project, pooled `DATABASE_URL` in BOTH Vercel projects, direct
(non-pooler) URL for migrations only, data migration + both-site
test. No `directUrl` in schema until then (unset env can break
`prisma generate` in CI/builds).

## GitHub / OpenCode
CI added (`.github/workflows/ci.yml`): npm ci, vitest, lint, tsc,
build — no secrets. `opencode.json` points at this doc + AGENTS.md.

## DB matrix update (Neon integration, 2026-12-20)
- Primary: Supabase (Auth + shared Postgres via Prisma `DATABASE_URL`).
- Neon: SUPPORTED env-gated as Prisma Postgres — schema now declares
  `directUrl = env("DIRECT_URL")` (verified: `prisma generate` and
  client init pass with DIRECT_URL unset, so current Supabase setup
  is unbroken). Activation (owner, only if moving DB): create Neon
  project -> pooled connection string (host contains `-pooler`) as
  `DATABASE_URL` + direct (non-pooler) string as `DIRECT_URL` in BOTH
  this site and its sister site (shared DB!) -> migrate data ->
  `npx prisma db push` uses DIRECT_URL -> test both sites. Supabase
  Auth stays regardless; only the Postgres host changes.
- Health: `/api/health` reports `{db:{configured,provider,
  directConfigured}}` — provider label only (neon/supabase/postgres),
  never host or credentials (`lib/db-provider.ts`, unit-tested).
