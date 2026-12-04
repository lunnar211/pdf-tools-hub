import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { getClientIp, checkGenericRateLimit } from "@/lib/rate-limit";
import { parseRanges, fileResponse } from "@/lib/files";
import { decodeEntities } from "@/app/api/word-to-pdf/route";
import { hashIp } from "@/lib/security";

function req(headers: Record<string, string>): Request {
  return new Request("http://localhost/api/x", { headers });
}

describe("getClientIp (H4: never trust the first x-forwarded-for entry)", () => {
  it("prefers x-real-ip", () => {
    expect(getClientIp(req({ "x-real-ip": "203.0.113.9", "x-forwarded-for": "1.2.3.4, 5.6.7.8" }))).toBe("203.0.113.9");
  });
  it("takes the LAST x-forwarded-for entry (the one Vercel appended)", () => {
    expect(getClientIp(req({ "x-forwarded-for": "1.2.3.4, 5.6.7.8, 203.0.113.9" }))).toBe("203.0.113.9");
  });
  it("does not take a spoofed first entry", () => {
    expect(getClientIp(req({ "x-forwarded-for": "9.9.9.9" }))).not.toBe("203.0.113.9");
  });
  it("falls back to unknown", () => {
    expect(getClientIp(req({}))).toBe("unknown");
  });
});

describe("generic rate limit (M7)", () => {
  it("allows up to the limit then blocks", async () => {
    const key = `test-${Date.now()}-${Math.random()}`;
    expect((await checkGenericRateLimit(key, 2, 60_000)).allowed).toBe(true);
    expect((await checkGenericRateLimit(key, 2, 60_000)).allowed).toBe(true);
    expect((await checkGenericRateLimit(key, 2, 60_000)).allowed).toBe(false);
  });
});

describe("parseRanges (M9: no duplicate/overlapping ranges)", () => {
  it("accepts disjoint ranges", () => {
    expect(parseRanges("1-3,5", 10)).toEqual({ ranges: [[1, 3], [5, 5]], error: null });
  });
  it("rejects an overlapping range", () => {
    const { error } = parseRanges("1-3,3-5", 10);
    expect(error).toMatch(/overlap/i);
  });
  it("rejects a duplicate page", () => {
    const { error } = parseRanges("2,2", 10);
    expect(error).toMatch(/overlap/i);
  });
  it("rejects a range contained in another", () => {
    const { error } = parseRanges("1-5,2-3", 10);
    expect(error).toMatch(/overlap/i);
  });
});

describe("fileResponse (L3: filename* UTF-8)", () => {
  it("includes filename* alongside filename", () => {
    const res = fileResponse(new Uint8Array([1, 2]), "my file.pdf", "application/pdf");
    const disp = res.headers.get("Content-Disposition") ?? "";
    expect(disp).toContain('filename="my file.pdf"');
    expect(disp).toContain("filename*=UTF-8''my%20file.pdf");
  });
});

describe("decodeEntities (L2)", () => {
  it("decodes named, decimal and hex entities", () => {
    expect(decodeEntities("&quot;hi&quot; &apos;x&apos; &#39;y&#39; &#x27;z&#x27; &amp; &copy;")).toBe(
      '"hi" \'x\' \'y\' \'z\' & ©',
    );
  });
  it("leaves unknown entities alone", () => {
    expect(decodeEntities("&bogus;")).toBe("&bogus;");
  });
});

describe("hashIp fail-closed (H3)", () => {
  const OLD = process.env.TOTP_ENCRYPTION_KEY;
  const OLD_AUTH = process.env.AUTH_SECRET;
  beforeEach(() => {
    delete process.env.TOTP_ENCRYPTION_KEY;
    delete process.env.AUTH_SECRET;
  });
  afterEach(() => {
    if (OLD === undefined) delete process.env.TOTP_ENCRYPTION_KEY;
    else process.env.TOTP_ENCRYPTION_KEY = OLD;
    if (OLD_AUTH === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = OLD_AUTH;
  });
  it("throws without a configured key instead of using a public salt", () => {
    expect(() => hashIp("203.0.113.10")).toThrow(/not configured/);
  });
  it("still works with an explicit salt", () => {
    expect(hashIp("203.0.113.10", "salt-a")).toMatch(/^[0-9a-f]{64}$/);
  });
});
