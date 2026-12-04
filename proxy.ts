// Next.js 16 proxy (the renamed middleware convention), Node.js runtime.
// Supabase Auth edition — replaces the old Auth.js JWT decoding.
// Rules (optimistic first gate ONLY; full authorization is re-checked
// server-side in every layout, page, and API route — see lib/admin.ts):
// - /admin/* (except /admin/verify-2fa and /admin/setup-2fa): requires a
//   Supabase session; without one -> /signin. With a session but no fresh
//   TOTP cookie -> /admin/verify-2fa (role itself is checked by the layout).
// - /account, /dashboard, /onboarding: require a Supabase session; otherwise -> /signin.
//   Age/suspension/role gates live in the pages, not here.
// - Everything else passes through; tools work for guests.
// The proxy NEVER imports Prisma or any DB code: it reads the Supabase
// session from cookies and the signed TOTP cookie only. When Supabase env
// vars are unset there can be no session, so guarded paths redirect to
// /signin, which shows the honest "not configured" state.
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { totpCookieFresh, TOTP_COOKIE_NAME } from "./lib/totp-session";

// Copy every Set-Cookie from `from` onto `to` (used when a redirect must
// carry the session cookies the Supabase client just refreshed — M4).
function copyCookies(from: NextResponse, to: NextResponse): NextResponse {
  for (const cookie of from.cookies.getAll()) {
    to.cookies.set(cookie.name, cookie.value, {
      path: cookie.path,
      expires: cookie.expires,
      maxAge: cookie.maxAge,
      domain: cookie.domain,
      secure: cookie.secure,
      httpOnly: cookie.httpOnly,
      sameSite: cookie.sameSite as "lax" | "strict" | "none" | undefined,
    });
  }
  return to;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isAdmin = pathname.startsWith("/admin");
  const isAccount = pathname === "/account" || pathname.startsWith("/account/");
  const isDashboard = pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  const isOnboarding = pathname === "/onboarding" || pathname.startsWith("/onboarding");
  if (!isAdmin && !isAccount && !isDashboard && !isOnboarding) return NextResponse.next();

  // ONE response object for the whole request: setAll() only adds cookies
  // to it, never reassigns it (the old forEach reassignment dropped all
  // but the last refreshed cookie — M4).
  const response = NextResponse.next({ request: req });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const signin = new URL("/signin", req.url);
  if (!url || !key) return NextResponse.redirect(signin);

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          req.cookies.set(name, value);
          response.cookies.set(name, value, options);
        });
      },
    },
  });
  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data?.user ?? null;
  } catch {
    user = null;
  }
  if (!user) return copyCookies(response, NextResponse.redirect(signin));

  if (isAdmin) {
    if (pathname === "/admin/verify-2fa" || pathname === "/admin/setup-2fa") {
      return response;
    }
    // Fast TOTP gate; the admin layout re-checks role + TOTP server-side,
    // so a non-admin with a stray cookie still never sees an admin page.
    if (!totpCookieFresh(req.cookies.get(TOTP_COOKIE_NAME)?.value)) {
      return copyCookies(response, NextResponse.redirect(new URL("/admin/verify-2fa", req.url)));
    }
    return response;
  }
  return response;
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/account", "/account/:path*", "/dashboard", "/dashboard/:path*", "/onboarding", "/onboarding/:path*"],
};
