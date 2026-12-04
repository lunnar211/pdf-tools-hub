import { test, expect } from "@playwright/test";

// H1: admin API routes require a FRESH TOTP verification, not just an
// admin session. These tests prove the unauthenticated / forged-cookie
// states without live credentials. The full positive case — a real admin
// session WITHOUT a TOTP cookie — needs the owner's admin Google login
// (live check, see SECURITY_REPORT.md); the route's gate is
// requireTotpAdmin() in lib/admin.ts, which returns null unless
// getAdminSession() succeeds AND totpFresh() holds.
test("admin users export rejects callers without a TOTP-verified admin session", async ({ request }) => {
  const res = await request.get("/api/admin/users/export");
  expect(res.status()).toBe(403);
});

test("admin users export rejects a forged TOTP cookie with no session", async ({ request }) => {
  const res = await request.get("/api/admin/users/export", {
    headers: { Cookie: "pth-totp=someone-else.1700000000000.0000000000000000000000000000000000000000000000000000000000000000" },
  });
  expect(res.status()).toBe(403);
});

test("all admin API routes reject unauthenticated callers", async ({ request }) => {
  expect((await request.get("/api/admin/overview")).status()).toBe(403);
  expect((await request.get("/api/admin/money/export")).status()).toBe(403);
  expect((await request.post("/api/admin/jobs/cleanup")).status()).toBe(403);
});
