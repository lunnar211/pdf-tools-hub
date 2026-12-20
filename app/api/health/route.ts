import { NextResponse } from "next/server";
import { dbHealth } from "@/lib/db-provider";

// Public health check: liveness + DB provider label only
// (neon/supabase/postgres/unconfigured). No secrets/hosts/user data.
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ ok: true, service: "pdf-tools-hub", time: new Date().toISOString(), db: dbHealth() });
}
