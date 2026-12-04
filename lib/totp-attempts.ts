// TOTP verification lockout: 5 consecutive failed codes lock the TOTP
// challenge for a user for 15 minutes. Failures are counted per user id
// (Prisma id) in Upstash Redis when configured, otherwise in a server-side
// in-memory map — the same fallback split as the guest rate limiter
// (lib/rate-limit.ts), with the same per-instance limitation on serverless.
// A successful code clears the count. Errors are generic on purpose: the
// caller reports "too many attempts" without saying whether the code or the
// lockout is the problem, and never reveals the remaining count.
import { Redis } from "@upstash/redis";

export const TOTP_MAX_FAILURES = 5;
export const TOTP_LOCK_MS = 15 * 60 * 1000;

type Entry = { failures: number; lockedUntil: number };
const mem = new Map<string, Entry>();

let redis: Redis | null | undefined;
function getRedis(): Redis | null {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    redis = null;
    return null;
  }
  try {
    redis = new Redis({ url, token });
  } catch {
    redis = null;
  }
  return redis;
}

function memEntry(userId: string): Entry {
  const now = Date.now();
  const e = mem.get(userId);
  if (!e || now >= e.lockedUntil) {
    // A stale lock has expired: start a fresh failure window.
    if (e && now >= e.lockedUntil && e.lockedUntil > 0 && e.failures >= TOTP_MAX_FAILURES) {
      mem.delete(userId);
      return { failures: 0, lockedUntil: 0 };
    }
    if (!e) return { failures: 0, lockedUntil: 0 };
  }
  return e;
}

export async function isTotpLocked(userId: string): Promise<boolean> {
  const r = getRedis();
  if (r) {
    try {
      const lockedUntil = await r.get<number>(`pth:totp-lock:${userId}`);
      if (typeof lockedUntil === "number" && lockedUntil > Date.now()) return true;
      if (typeof lockedUntil === "number") await r.del(`pth:totp-lock:${userId}`).catch(() => null);
      return false;
    } catch {
      // fall through to memory
    }
  }
  const e = mem.get(userId);
  return Boolean(e && e.lockedUntil > Date.now());
}

export async function recordTotpFailure(userId: string): Promise<boolean> {
  const r = getRedis();
  if (r) {
    try {
      const key = `pth:totp-fail:${userId}`;
      const count = await r.incr(key);
      if (count === 1) await r.expire(key, Math.ceil(TOTP_LOCK_MS / 1000));
      if (count >= TOTP_MAX_FAILURES) {
        await r.set(`pth:totp-lock:${userId}`, Date.now() + TOTP_LOCK_MS, { ex: Math.ceil(TOTP_LOCK_MS / 1000) });
        await r.del(key).catch(() => null);
        return true;
      }
      return false;
    } catch {
      // fall through to memory
    }
  }
  const e = memEntry(userId);
  e.failures += 1;
  if (e.failures >= TOTP_MAX_FAILURES) {
    e.lockedUntil = Date.now() + TOTP_LOCK_MS;
    mem.set(userId, e);
    return true;
  }
  mem.set(userId, e);
  return false;
}

export async function clearTotpFailures(userId: string): Promise<void> {
  const r = getRedis();
  if (r) {
    try {
      await r.del(`pth:totp-fail:${userId}`, `pth:totp-lock:${userId}`);
    } catch {
      // ignore
    }
  }
  mem.delete(userId);
}
