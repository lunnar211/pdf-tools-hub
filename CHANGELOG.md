# CHANGELOG — PDF Tools Hub

## Grayscale PDF + Convert-button fix 2026-12-19 (1 new tool, 32 total)
- **Competitor research (this run):** iLovePDF, Smallpdf, Sejda, PDF24 Tools, Xodo — read via web research as a visitor. Free tiers are tight (Smallpdf ~2 tasks/day, Sejda 3 tasks/hour, Xodo 1 action/day; iLovePDF per-tool size caps; PDF24 free with ads). All offer grayscale/black-and-white conversion for printing; PDF Tools Hub did not. Ideas only — no code, text or branding copied.
- **NEW — Grayscale PDF (`/grayscale-pdf`):** browser tool, `grayscalePdf()` + pure `grayscalePixels()` in `lib/pdf-client.ts` (same render path as Flatten) — grey shades or pure black-and-white (threshold 180, pale backgrounds drop to white), 72/150/300 DPI, capped at 50 pages, reports pages/mode/size before-after. Honest note on the page: pages become pictures, text is no longer selectable.
- **FIXED — server-tool Convert button:** it looked enabled with no file chosen (noted 17 Dec). `ToolShell` now takes `minFiles` (Merge = 2, other server tools = 1, passed by `ToolPage`); Convert stays disabled with a plain hint until enough files are ready, matching the browser tools.
- **Wiring:** registered in `lib/site.ts` (homepage count 32 automatically), `lib/tool-content.ts`, command-palette synonyms (`grayscale`, `black white`, `bw`, `print`…), `lib/next-tools.ts`, a `contrast` icon in the tool grid, OG image from the site default.
- **FIXED — stale tool count:** Premium/pricing copy said "All 12 tools"; both now read the live count from `TOOLS.length` (32), so it can never go stale again.
- **Tests:** unit `tests/unit/grayscale.test.ts` (grey luminance + alpha kept; bw threshold); e2e in `tests/e2e/new-tools.spec.ts` (grayscale keeps page count, drops text layer, shows result note; Merge Convert disabled with 0 and 1 file, enabled with 2).

## Repair PDF + Flatten PDF 2026-12-09 (2 new tools, 31 total)
- **Competitor research (this run):** iLovePDF, Smallpdf, PDF24 Tools, Sejda, Adobe Acrobat Online — read as a visitor. All five offer Repair, Flatten, Protect/Unlock, PDF to Excel/PPT and Crop. Protect/Unlock stays SKIPPED (evaluated 2026-12-04: no sound encryption option exists; a fake lock is not shipped). Crop already exists inside Page size & margins. True text editing already exists (Edit PDF text). PDF to Excel/PPT and AI summarising are the next ideas in the queue — both need a new dependency or an AI key, so neither was built this run.
- **NEW — Repair PDF (`/repair-pdf`):** browser tool, `repairPdf()` in `lib/pdf-tools-core.ts` — parses the file and writes it out again with a fresh structure, fixing broken cross-reference tables, trailing junk and missing trailers. Reports pages recovered and sizes before/after. Fails honestly on files that cannot be read or are password-protected (plain `PDFDocument.load`, no `ignoreEncryption`, so an encrypted file is never silently turned into an unprotected copy).
- **NEW — Flatten PDF (`/flatten-pdf`):** browser tool, `flattenPdf()` in `lib/pdf-client.ts` (same render path as Redact's page flattening) — renders every page to an image at 72/150/300 DPI and rebuilds the file from those images, so forms, annotations and the text layer are gone. Capped at 50 pages. Honest note on the page: text becomes unselectable and the file usually grows.
- **Wiring:** both tools registered in `lib/site.ts` (count on the homepage is now 31 automatically), `lib/tool-content.ts` (how-to, use cases, FAQs, honest limits), command-palette synonyms (`repair`, `flatten`, `corrupt`, `rasterize`…), `lib/next-tools.ts` suggestions, and a `wrench` icon in the tool grid. `SimplePdfTool` now accepts an optional `resultNote` from `onConvert` so a tool can report what it did (pages recovered, DPI used).
- **Tests:** unit `repair` describe block in `tests/unit/pdf-tools-core.test.ts` (same pages/text after repair, trailing junk repaired, non-PDF rejected); e2e in `tests/e2e/new-tools.spec.ts` (repair keeps pages + text; flatten keeps page count and removes the text layer). Flatten has no Node unit test — it needs a browser canvas, like the other pdf.js render paths.

## New PDF tools + redesign 2026-12-04 (16 new tools, 29 total)

- **New browser tools (all run on the device, files never leave it):** Extract pages, Delete pages, PDF to Text (text layer + word/character counts + copy/download .txt), Sign PDF (draw or type a signature, place on any page — a visible signature image, NOT a certified digital signature), PDF Metadata (view/edit title/author/subject/keywords, remove metadata + strip the XMP packet), Stamp PDF (custom text, date stamp, Page X of Y, Bates numbers), PDF to PNG/WebP at 72/150/300 DPI (extends the PDF-to-JPG engine), Page size & margins (A4/Letter/A3/A5/Legal resize, crop, add margins), N-up (2/4/6/9/16 per sheet) + Booklet maker (printer's-spread imposition), Odd/even pages + Merge front & back scans (interleave two PDFs), Text to PDF + Markdown to PDF (headings, lists, bold, code blocks), Secure Redact (search-or-draw blackout, marked pages rasterized/flattened so the text is truly gone), Compare PDFs (per-page pixel change score + red difference view), Annotator (highlight, underline, box, note — burned into the pages), PDF Viewer (fullscreen + keyboard navigation), PDF Inspector (page count, paper sizes/orientation, declared fonts, version, metadata — honest facts only).
- **Shared core:** `lib/pdf-tools-core.ts` — pure pdf-lib operations (page specs, extract/delete, odd/even, interleave, metadata, stamps, geometry, N-up, booklet, text/Markdown to PDF, annotations, inspector) with no DOM, so they are unit-tested in Node. `lib/pdf-client.ts` gains `renderPdfPagesToImages` (PNG/JPEG/WebP) and `extractPdfText` (pdf.js text layer). Note: pdf-lib's `embedPdf()` defaults to embedding only page 1 — all call sites now pass every page index explicitly.
- **Password protect / unlock: SKIPPED, deliberately.** Evaluated 2026-12-04: no sound option exists (qpdf-wasm unmaintained and unreliable on Vercel serverless; pure-JS libraries do not implement the standard encryption handlers real readers enforce). No fake lock is shipped; the reason is documented in README, the homepage FAQ, and the tool list.
- **Redesign (same teal #0d9488 + orange #ea580c system, no rebrand):** homepage now shows the live tool count (29), a universal drop zone (drop a PDF, pick the tool — file held in memory only, consumed once), a "Most used" curated row, local favourites (star to pin, browser only, no account), Cmd/Ctrl+K command palette in the navbar (synonym search: "bates", "redact", "jpg"…), and every tool page keeps the consistent 3-step how-to, honest file-size limits (4.5 MB server / 25 MB browser), and the same upload/progress/error/download UX. No existing URL changed.
- **Fixed the 2 pre-existing Playwright failures:** homepage heading is now "Every tool on one page" (the page copy was wrong, not the test); the `tools.spec.ts:270` expectation for `/jpg-to-pdf` was the wrong side — that URL deliberately redirects permanently to `/image-to-pdf` (`next.config.ts`, keeping old links and rankings working), so the test now expects the redirect target's heading, "Image to PDF".
- **Tests:** new `tests/unit/pdf-tools-core.test.ts` (22 tests) and `tests/e2e/new-tools.spec.ts` (8 tests: extract, delete, pdf-to-text, stamp, sign, text-to-pdf, inspector, pdf-to-png). The full E2E suite now makes ~22 counted conversions against one test server's real 20/day guest budget, so the Playwright webServer sets a test-only `PTH_E2E_GUEST_LIMIT=200` (`playwright.config.ts`; read in `lib/rate-limit.ts`, production never sets it, limit logic unchanged). Verification this run: `npm test` 121/121 passed (18 files), `npm run lint` exit 0 (0 errors, 5 pre-existing warnings), `npm run build` exit 0, `npx playwright test` 49/49 passed (incl. the 2 fixed specs).

## Security fixes 2026-12-04 (audit H1–H4, M1–M13, L1–L8)

- **H1 — TOTP now enforced on admin APIs + actions.** New `requireTotpAdmin()` (`lib/admin.ts`) returns null unless the admin session is valid AND the TOTP step is fresh; all 4 `/api/admin/*` routes and all 14 actions in `app/admin/actions.ts` use it. New Playwright spec `tests/e2e/admin-totp.spec.ts` (3 tests).
- **H2 — TOTP lockout.** `lib/totp-attempts.ts`: 5 consecutive failed codes lock the challenge for 15 min (Upstash Redis when configured, else in-memory); generic "too many attempts" error; success clears the count.
- **H3 — Fail closed on missing key.** `totpSessionKey()` / `totpKey()` / `hashIp()` throw instead of deriving from `""` / `"unconfigured"`; `parseTotpVerifiedAt()` returns null when unconfigured; `totpCookieFresh()` rejects future timestamps; `/admin/verify-2fa` shows a configuration error. Owner must confirm `TOTP_ENCRYPTION_KEY` is set in Vercel production (agents cannot read Vercel env values).
- **H4 — Real client IP.** `getClientIp()` prefers `x-real-ip`, else the LAST `x-forwarded-for` entry (Vercel appends the real IP at the end); never the first entry.
- **M1 — Paddle webhook verifies price.** `verifyTransactionPremium()` / `verifySubscriptionPremium()` (`lib/paddle.ts`) check items' price id against `PADDLE_PRICE_ID` (or a server-to-server lookup) and totals vs the price fetched from Paddle; Premium only for status `active` (trialing/past_due stay FREE); unknown `custom_data` user ids are skipped.
- **M2 — TOTP cookie bound to the user.** Cookie value is now `<supabaseUserId>.<ts>.<HMAC>`; `getAdminSession()` verifies the bound id matches the session. Old two-part cookies are rejected (admins re-verify once).
- **M3 — Sign-out clears the TOTP cookie in production** (Secure + Path=/ + SameSite=Lax + HttpOnly, matching `setTotpCookie()`).
- **M4 — proxy.ts keeps all refreshed cookies.** One `NextResponse` for the whole request; refreshed cookies are copied onto redirect responses.
- **M5 — 4.5 MB server cap, enforced.** `MAX_SERVER_BYTES` (4.5 MB) per file on all 5 server routes + total cap for merge and image-to-PDF fallback; `ToolPage` passes 4.5 MB per file + total; homepage/FAQ wording fixed ("4.5 MB on server tools, 25 MB in browser tools").
- **M6 — TOTP reset needs the current step.** `startTotpSetup()` requires a fresh TOTP cookie or a valid current code before replacing an existing secret; the reset is audit-logged.
- **M7 — Support + checkout rate-limited** (5/hour per IP; checkout also 5/hour per user) via a generic limiter in `lib/rate-limit.ts`.
- **M8 — Quota race + failed conversions.** `countJobsToday()` counts SUCCESS only; `countUsage()` consumes atomically via a Prisma transaction (`tryConsumeJob`); new `POST /api/usage/refund` + `refundToolUse()` wired into all browser tools' failure paths.
- **M9 — Split/page caps.** `parseRanges()` rejects duplicate/overlapping ranges; split caps at 500 emitted pages + 25 MB ZIP; PDF-to-Word caps at 200 pages.
- **M10 — Onboarding gate enforced.** New `app/account/layout.tsx` + `app/dashboard/layout.tsx` redirect signed-in, ACTIVE, not-age-confirmed users to `/onboarding`.
- **M11 — Downsample bounds.** `inflateSync` gets `maxOutputLength`; images over 100 MP are skipped before allocation; content-stream inflation capped at 10 MB.
- **M12 — Audit trail survives deletion.** Account delete, admin `deleteUser`, and under-13 onboarding delete null out `actorId` instead of deleting audit rows.
- **M13 — Turnstile row removed** from `/admin/providers` (advertised but never implemented; Turnstile itself was NOT implemented).
- **L1–L5, L7:** account export excludes admin notes; Word-to-PDF decodes named/decimal/hex entities; `Content-Disposition` gains `filename*` UTF-8; webhook validates event shape up front (400 on malformed) and verifies the resolved user exists; checkout reuses the stored Paddle customer id; `console.error("PDF_TO_WORD_ERROR", …)` removed.
- **L6:** in-memory rate-limit fallback is per-instance (unchanged, documented) — set `UPSTASH_REDIS_REST_URL`/`TOKEN` in production. **L8:** CSP `unsafe-inline` unchanged (accepted, standard for Next.js).
- **Lint:** `public/tesseract/**` (vendored OCR glue) is now ignored by ESLint — its pre-existing style errors made `npm run lint` exit 1; no vendored code was changed.
- **Verification this run:** `npm test` 99/99 passed; `npm run lint` exit 0 (0 errors, 5 pre-existing warnings); `npm run build` exit 0; Playwright 39 passed / 41 — the 2 failures are pre-existing and unrelated (`motion.spec.ts` expects a homepage heading "Every tool on one page" that the homepage does not render — it renders "Every tool on the desk"; `tools.spec.ts:270` landing-page heading). Live probes on a local production build: split overlap → 400, valid split → 200 with `filename*`, admin exports → 403 logged out / with a forged cookie. `npm audit` still cannot run in this sandbox (registry policy denial) — owner must run it elsewhere. Live TOTP/API checks with a real admin session still need the owner (no live admin login exists in this sandbox).

## supabase-dashboard (branch, not merged)

- **One admin identity (same as LeadsForceGen).** Admin access on every site is
  the same admin email via ADMIN_EMAILS + Google sign-in (primary) + mandatory
  TOTP 2FA for /admin. NEW: email + password sign-in is now offered alongside
  Google via Supabase Auth (`signInWithPassword`). The admin account itself
  must be created by the owner in the Supabase dashboard (Authentication →
  Add user) with a fresh password never shared in chat, and the Email provider
  must be enabled there by him. No password from chat history is ever used,
  stored, or put in any file. Errors are deliberately generic (wrong password,
  unknown email, and disabled Email provider all show the same message).
- **Full admin panel.** The existing overview (live counts), Users (search,
  role/plan/status, suspend/unsuspend, plan change, delete with confirmation),
  Money (live Paddle orders + revenue totals), Usage, Settings (limits, tool
  kill-switches, banner, ads, API budget cap), Support inbox, and audit Logs
  pages were verified live-data-only. NEW: a read-only **Database overview**
  page (row counts for every shared table + recent jobs/users/actions/errors;
  no edits, no deletes, no SQL console, no sensitive columns selected) and a
  **Tokens & providers** page (status by NAME only — Set/Not set booleans,
  never any key/token/secret value; spend cap + maintenance + disabled-tool
  kill-switches shown with a link to Settings for edits). Admin role gating
  is enforced server-side on every admin page and every admin API route.
  Note: PDF Tools Hub has no manual-payment-proof flow (Paddle only), so no
  approve/reject queue was invented for it.
- **Professional redesign (design system, not a rebrand).** The site already
  matched the researched flat SaaS direction (teal #0d9488 + orange #ea580c,
  Plus Jakarta Sans), so the work systematized it instead of changing the
  look: documented tokens + rules at the top of `app/globals.css`, consistent
  form-control base styles (44px touch targets, layered so per-page Tailwind
  classes still win), pointer cursor on clickable buttons, selection colour,
  the existing visible orange focus ring and reduced-motion support kept.
  Home, pricing, and tool pages keep their URLs and honest copy; pricing
  still shows no invented price (price lives at the Paddle checkout).
- **Tests.** New Playwright mobile spec: 360px pages (home, pricing, tool,
  sign-in) have no horizontal overflow; keyboard focus moves through home
  navigation; sign-in email form is keyboard reachable (or the page honestly
  shows not-configured); admin database/providers pages redirect to sign-in
  when logged out.

- **Same-database dashboard wiring (no new database).** PDF Tools Hub now has a
  signed-in `/dashboard` route mirroring LeadsForceGen's `/dashboard`, reading
  live data only from the owner's existing Supabase "LeadForge" project via the
  shared Prisma schema: profile (name/email/plan from the Supabase Auth identity
  + Prisma User row), conversions used today vs the plan quota, and the 10 most
  recent Job rows, plus quick tool links and a link to `/account` for data
  management. No demo, hardcoded, or placeholder numbers anywhere on the page.
- **Auth gating.** `/dashboard` is gated by the same Supabase-session proxy
  rule as `/account` (signed-out visitors redirect to `/signin`); the page
  itself re-checks the session server-side and redirects to `/signin` when
  there is none. When the database is not configured, the page shows an honest
  "not configured yet" banner instead of numbers; when the database is set but
  the profile cannot load, it says the data is unavailable right now.
- **Privacy.** `/dashboard` is excluded from the sitemap (private pages are
  never listed) and added to `robots.txt` disallow, and its metadata sets
  `robots: index false`. A Dashboard link appears in the navbar only while
  signed in, next to Account.
- **Schema compatibility (read-only comparison vs ai-studio).** All shared
  Prisma models and enums have identical columns in both repos. Drift found
  (no code change made for it): ai-studio alone adds the LogoGeneration,
  AiUsageLog, and PhotoJob tables, and PDF Tools Hub's Job model carries two
  extra indexes. Consequence: the ONE schema push must come from ai-studio
  (the superset); PDF Tools Hub must never push its schema afterward, or the
  push would treat the ai-studio-only tables as removed. This agent ran no
  `prisma db push`.
- **Tests.** New Playwright checks: `/dashboard` redirects to `/signin` when
  logged out, and the sitemap excludes `/dashboard`.
