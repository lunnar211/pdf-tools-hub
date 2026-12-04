// Free tier: 20 conversions per day per IP.
// Upstash Redis is used ONLY when both env vars are set; otherwise an
// in-memory per-IP fallback is used. The fallback does not persist across
// serverless instances or restarts -- see README.
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// PTH_E2E_GUEST_LIMIT is a TEST-ONLY override: the Playwright webServer
// sets it so the whole E2E suite (now ~22 counted conversions) fits in one
// test server's daily budget. Production never sets it, so the real limit
// stays 20; the limit logic itself is unchanged and still enforced.
export const FREE_DAILY_LIMIT =
  Math.max(1, Number(process.env.PTH_E2E_GUEST_LIMIT ?? 20) || 20);

const mem = new Map<string, { count: number; resetAt: number }>();

function memoryCheck(ip: string): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const entry = mem.get(ip);
  if (!entry || now >= entry.resetAt) {
    mem.set(ip, { count: 1, resetAt: now + 24 * 60 * 60 * 1000 });
    return { allowed: true, remaining: FREE_DAILY_LIMIT - 1 };
  }
  if (entry.count >= FREE_DAILY_LIMIT) return { allowed: false, remaining: 0 };
  entry.count += 1;
  return { allowed: true, remaining: FREE_DAILY_LIMIT - entry.count };
}

let limiter: Ratelimit | null = null;
function getLimiter(): Ratelimit | null {
  if (limiter) return limiter;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    limiter = new Ratelimit({
      redis: new Redis({ url, token }),
      limiter: Ratelimit.slidingWindow(FREE_DAILY_LIMIT, "1 d"),
      prefix: "pdf-tools-hub",
    });
  } catch {
    return null;
  }
  return limiter;
}

export async function checkRateLimit(ip: string): Promise<{ allowed: boolean; remaining: number }> {
  const rl = getLimiter();
  if (!rl) return memoryCheck(ip);
  try {
    const res = await rl.limit(ip);
    return { allowed: res.success, remaining: res.remaining };
  } catch {
    return memoryCheck(ip);
  }
}

/**
 * Read the remaining guest quota WITHOUT consuming one. Used by the
 * free-limit counter (GET /api/usage/remaining). The in-memory fallback
 * reads the entry without incrementing; Upstash uses getRemaining.
 */
export async function peekRateLimit(ip: string): Promise<{ remaining: number }> {
  const rl = getLimiter();
  if (rl) {
    try {
      const res = (await rl.getRemaining(ip)) as unknown as { remaining?: number };
      if (typeof res?.remaining === "number") return { remaining: res.remaining };
    } catch {
      // fall through to the memory peek
    }
  }
  const entry = mem.get(ip);
  if (!entry || Date.now() >= entry.resetAt) return { remaining: FREE_DAILY_LIMIT };
  return { remaining: Math.max(0, FREE_DAILY_LIMIT - entry.count) };
}

export function getClientIp(req: Request): string {
  // Vercel sets x-real-ip to the real client IP. x-forwarded-for is a
  // client-influenced chain: Vercel APPENDS the real IP at the END, so the
  // FIRST entry is attacker-controlled and must never be trusted. Take the
  // last entry (closest to us) when x-real-ip is absent.
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return "unknown";
}

/**
 * Generic per-key rate limit (non-tool endpoints): `limit` attempts per
 * `windowMs`. Uses Upstash Redis when configured, otherwise an in-memory
 * map — same fallback split (and same per-instance limitation) as the
 * guest rate limiter above. Returns { allowed, remaining }.
 */
const genericMem = new Map<string, { count: number; resetAt: number }>();

export async function checkGenericRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<{ allowed: boolean; remaining: number }> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    try {
      const client = new Redis({ url, token });
      const redisKey = `pth:rl:${key}`;
      const count = await client.incr(redisKey);
      if (count === 1) await client.expire(redisKey, Math.ceil(windowMs / 1000));
      return { allowed: count <= limit, remaining: Math.max(0, limit - count) };
    } catch {
      // fall through to memory
    }
  }
  const now = Date.now();
  const entry = genericMem.get(key);
  if (!entry || now >= entry.resetAt) {
    genericMem.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1 };
  }
  if (entry.count >= limit) return { allowed: false, remaining: 0 };
  entry.count += 1;
  return { allowed: true, remaining: limit - entry.count };
}
