import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  createTotpCookieValue,
  parseTotpVerifiedAt,
  parseTotpUserId,
  totpCookieFresh,
  TOTP_VALID_MS,
} from "@/lib/totp-session";

describe("TOTP session cookie (signed, server-checked, user-bound)", () => {
  const OLD = process.env.TOTP_ENCRYPTION_KEY;
  const OLD_AUTH = process.env.AUTH_SECRET;
  beforeEach(() => {
    process.env.TOTP_ENCRYPTION_KEY = "test-totp-key-for-unit-tests-only";
    delete process.env.AUTH_SECRET;
  });
  afterEach(() => {
    if (OLD === undefined) delete process.env.TOTP_ENCRYPTION_KEY;
    else process.env.TOTP_ENCRYPTION_KEY = OLD;
    if (OLD_AUTH === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = OLD_AUTH;
  });

  it("round-trips a fresh timestamp", () => {
    const now = Date.now();
    const value = createTotpCookieValue(now, "supabase-user-1");
    expect(parseTotpVerifiedAt(value)).toBe(new Date(now).toISOString());
    expect(parseTotpVerifiedAt(value, "supabase-user-1")).toBe(new Date(now).toISOString());
    expect(parseTotpUserId(value)).toBe("supabase-user-1");
    expect(totpCookieFresh(value)).toBe(true);
  });
  it("rejects tampered timestamps and signatures", () => {
    const value = createTotpCookieValue(Date.now(), "supabase-user-1");
    const [userId, ts, sig] = value.split(".");
    expect(parseTotpVerifiedAt(`${userId}.${Number(ts) + 1000}.${sig}`)).toBeNull();
    expect(parseTotpVerifiedAt(`${userId}.${ts}.0000000000000000000000000000000000000000000000000000000000000000`)).toBeNull();
    expect(parseTotpVerifiedAt("garbage")).toBeNull();
    expect(parseTotpVerifiedAt(null)).toBeNull();
    expect(parseTotpVerifiedAt("")).toBeNull();
  });
  it("rejects expired values", () => {
    const old = createTotpCookieValue(Date.now() - TOTP_VALID_MS - 1000, "u1");
    expect(parseTotpVerifiedAt(old)).not.toBeNull(); // signature still valid
    expect(totpCookieFresh(old)).toBe(false);
  });
  it("rejects values signed under a different key", () => {
    const value = createTotpCookieValue();
    process.env.TOTP_ENCRYPTION_KEY = "a-different-key";
    expect(parseTotpVerifiedAt(value)).toBeNull();
  });
  it("rejects future timestamps", () => {
    const future = createTotpCookieValue(Date.now() + 60_000, "u1");
    expect(parseTotpVerifiedAt(future)).not.toBeNull(); // signature valid
    expect(totpCookieFresh(future)).toBe(false);
  });
  it("rejects a cookie bound to a different user", () => {
    const value = createTotpCookieValue(Date.now(), "supabase-user-1");
    expect(parseTotpVerifiedAt(value, "supabase-user-2")).toBeNull();
    expect(parseTotpVerifiedAt(value, "supabase-user-1")).not.toBeNull();
  });
  it("rejects the old two-part cookie format", () => {
    expect(parseTotpVerifiedAt(`${Date.now()}.abcdef`)).toBeNull();
  });
  it("fails closed when no key is configured", () => {
    delete process.env.TOTP_ENCRYPTION_KEY;
    delete process.env.AUTH_SECRET;
    expect(() => createTotpCookieValue()).toThrow(/not configured/);
    expect(parseTotpVerifiedAt("u1.1700000000000.abcdef")).toBeNull();
    expect(totpCookieFresh("u1.1700000000000.abcdef")).toBe(false);
  });
});
