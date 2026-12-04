// Admin TOTP second-step session, carried as a signed httpOnly cookie.
// WHY A COOKIE (and why custom TOTP is kept): Supabase Auth has no notion of
// this site's admin 2FA step, and Supabase's built-in MFA would add a second
// authenticator enrolment (MFA factors on the Auth user) plus a separate
// challenge flow for a step that only admins ever take. The existing custom
// TOTP (RFC 6238, secret AES-256-GCM-encrypted in the Prisma User row) is
// already built, tested, and understood, so it is kept: after a correct code,
// the server sets this cookie; every /admin page and API route re-checks it
// server-side via getAdminSession() (lib/admin.ts), and the proxy also checks
// it for a fast redirect.
//
// Cookie value (2026-12-04, user-bound): `<supabaseUserId>.<timestamp>.<HMAC>`
// where the HMAC covers `<supabaseUserId>.<timestamp>`, keyed by
// TOTP_ENCRYPTION_KEY (legacy AUTH_SECRET accepted as a fallback so existing
// encrypted TOTP secrets keep decrypting if the owner reuses the old value
// under the new name). A cookie minted for one admin cannot be replayed
// under another admin's session: getAdminSession() verifies the bound id
// matches the current Supabase session. Old two-part (`ts.sig`) cookies are
// rejected — admins re-verify once after this deploy.
//
// FAIL CLOSED: when no key is configured, totpSessionKey() throws,
// createTotpCookieValue() throws, and parseTotpVerifiedAt() returns null
// (TOTP unverifiable) instead of deriving a key from an empty string,
// which anyone could recompute. Future timestamps are rejected.
import crypto from "node:crypto";
import { totpKeyConfigured } from "./security";

export const TOTP_COOKIE_NAME = "pth-totp";
export const TOTP_VALID_MS = 12 * 60 * 60 * 1000;

export function totpSessionConfigured(): boolean {
  return totpKeyConfigured();
}

function totpSessionKey(): Buffer {
  const secret = process.env.TOTP_ENCRYPTION_KEY ?? process.env.AUTH_SECRET ?? "";
  if (!secret) throw new Error("TOTP_ENCRYPTION_KEY is not configured.");
  return crypto.createHash("sha256").update(`pth-totp-session:${secret}`).digest();
}

/** Mint a cookie value bound to a Supabase user id. Throws when unconfigured. */
export function createTotpCookieValue(atMs: number = Date.now(), userId = ""): string {
  const payload = `${userId}.${atMs}`;
  const sig = crypto.createHmac("sha256", totpSessionKey()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

/**
 * Parse + verify a cookie value. Returns the verified-at ISO timestamp, or
 * null when the value is missing, malformed, tampered, expired-key, or
 * (when expectedUserId is given) bound to a different user. Never throws.
 */
export function parseTotpVerifiedAt(
  value: string | null | undefined,
  expectedUserId?: string | null,
): string | null {
  if (!value) return null;
  if (!totpSessionConfigured()) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [userId, ts, sig] = parts;
  if (!ts || !sig || !/^\d+$/.test(ts)) return null;
  if (expectedUserId !== undefined && expectedUserId !== null && userId !== expectedUserId) return null;
  let expected: string;
  try {
    expected = crypto.createHmac("sha256", totpSessionKey()).update(`${userId}.${ts}`).digest("hex");
  } catch {
    return null;
  }
  try {
    if (sig.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  } catch {
    return null;
  }
  const ms = Number(ts);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

/** The user id a cookie value is bound to (null when unverifiable). */
export function parseTotpUserId(value: string | null | undefined): string | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3 || !parts[0]) return null;
  return parseTotpVerifiedAt(value) ? parts[0] : null;
}

export function totpCookieFresh(value: string | null | undefined): boolean {
  const at = parseTotpVerifiedAt(value);
  if (!at) return false;
  const ms = new Date(at).getTime();
  if (!Number.isFinite(ms)) return false;
  const age = Date.now() - ms;
  // Future timestamps are rejected: 0 <= age < TOTP_VALID_MS.
  return age >= 0 && age < TOTP_VALID_MS;
}
