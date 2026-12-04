"use server";
import QRCode from "qrcode";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { generateTotpSecret, encryptSecret, decryptSecret, verifyTotp, totpAuthUrl, totpKeyConfigured } from "@/lib/security";
import { getAdminSession, audit, totpFresh } from "@/lib/admin";
import { createTotpCookieValue, TOTP_COOKIE_NAME, TOTP_VALID_MS, totpSessionConfigured } from "@/lib/totp-session";
import { isTotpLocked, recordTotpFailure, clearTotpFailures } from "@/lib/totp-attempts";

// Sets the signed, httpOnly TOTP cookie after a correct code. Server-side
// only: the value is never readable by page JavaScript, and every admin
// page/API route re-verifies its signature server-side. The cookie is bound
// to the admin's Supabase user id (M2) — it verifies to null under any
// other admin's session.
async function setTotpCookie(supabaseId: string) {
  const store = await cookies();
  store.set(TOTP_COOKIE_NAME, createTotpCookieValue(Date.now(), supabaseId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(TOTP_VALID_MS / 1000),
  });
}

const LOCKED_ERROR = "Too many attempts. Try again in 15 minutes.";

export async function startTotpSetup(code?: string): Promise<{ ok: boolean; qr?: string; url?: string; error?: string }> {
  const admin = await getAdminSession();
  if (!admin) return { ok: false, error: "Not signed in as admin." };
  if (!prisma) return { ok: false, error: "Database not configured." };
  if (!totpKeyConfigured() || !totpSessionConfigured()) {
    return { ok: false, error: "Two-factor authentication is not configured on this site (TOTP_ENCRYPTION_KEY missing). Ask the owner to set it." };
  }
  const existing = await prisma.user.findUnique({ where: { id: admin.userId } });
  if (existing?.totpEnabled && existing.totpSecretEncrypted) {
    // M6: resetting an existing secret needs proof of the CURRENT second
    // step — either a fresh TOTP cookie or a valid current code. An admin
    // session alone must never be able to silently replace the secret and
    // lock the real admin out.
    const freshCookie = totpFresh(admin.totpVerifiedAt);
    let codeOk = false;
    if (!freshCookie && code) {
      try {
        codeOk = verifyTotp(decryptSecret(existing.totpSecretEncrypted), code);
      } catch {
        codeOk = false;
      }
    }
    if (!freshCookie && !codeOk) {
      return { ok: false, error: "To replace your 2FA secret, first verify with your current authenticator code (or re-verify 2FA)." };
    }
    await audit(admin.userId, "totp.reset", "User", admin.userId);
  }
  let secret: string;
  try {
    secret = generateTotpSecret();
    const url = totpAuthUrl(secret, admin.email);
    await prisma.user.update({
      where: { id: admin.userId },
      data: { totpSecretEncrypted: encryptSecret(secret), totpEnabled: false },
    });
    const qr = await QRCode.toDataURL(url);
    return { ok: true, qr, url };
  } catch {
    return { ok: false, error: "Two-factor setup could not be started. Check the site configuration and try again." };
  }
}

export async function verifyTotpSetup(code: string): Promise<{ ok: boolean; error?: string }> {
  const admin = await getAdminSession();
  if (!admin) return { ok: false, error: "Not signed in as admin." };
  if (!prisma) return { ok: false, error: "Database not configured." };
  if (await isTotpLocked(admin.userId)) return { ok: false, error: LOCKED_ERROR };
  const user = await prisma.user.findUnique({ where: { id: admin.userId } });
  if (!user?.totpSecretEncrypted) return { ok: false, error: "No setup in progress. Generate a code first." };
  let secret: string;
  try {
    secret = decryptSecret(user.totpSecretEncrypted);
  } catch {
    return { ok: false, error: "Stored secret could not be read. Generate a new one." };
  }
  if (!verifyTotp(secret, code)) {
    await recordTotpFailure(admin.userId);
    return { ok: false, error: "That code did not match. Check your authenticator app and try again." };
  }
  await clearTotpFailures(admin.userId);
  await prisma.user.update({ where: { id: admin.userId }, data: { totpEnabled: true } });
  try {
    await setTotpCookie(admin.supabaseId);
  } catch {
    return { ok: false, error: "Two-factor is enabled, but the session cookie could not be created (configuration error). Sign in again." };
  }
  return { ok: true };
}

export async function verifyTotpChallenge(code: string): Promise<{ ok: boolean; error?: string }> {
  const admin = await getAdminSession();
  if (!admin) return { ok: false, error: "Not signed in as admin." };
  if (!prisma) return { ok: false, error: "Database not configured." };
  if (await isTotpLocked(admin.userId)) return { ok: false, error: LOCKED_ERROR };
  const user = await prisma.user.findUnique({ where: { id: admin.userId } });
  if (!user?.totpEnabled || !user.totpSecretEncrypted) return { ok: false, error: "Two-factor setup is not finished. Go to 2FA setup first." };
  let secret: string;
  try {
    secret = decryptSecret(user.totpSecretEncrypted);
  } catch {
    return { ok: false, error: "Stored secret could not be read." };
  }
  if (!verifyTotp(secret, code)) {
    await recordTotpFailure(admin.userId);
    return { ok: false, error: "That code did not match." };
  }
  await clearTotpFailures(admin.userId);
  try {
    await setTotpCookie(admin.supabaseId);
  } catch {
    return { ok: false, error: "The code was correct, but the session cookie could not be created (configuration error). Ask the owner to check TOTP_ENCRYPTION_KEY." };
  }
  return { ok: true };
}
