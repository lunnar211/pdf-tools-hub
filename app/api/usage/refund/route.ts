// POST /api/usage/refund { tool } — refund one charged browser conversion
// when the conversion itself failed (M8). Signed-in users only: the most
// recent SUCCESS Job row for this user/tool today is deleted, so the failed
// attempt does not consume quota. Guests cannot be refunded this way
// (their counter is per-IP, not a row). Best-effort: always 200 when the
// caller is signed in, with refunded true/false.
import { getCurrentUser } from "@/lib/supabase/server";
import { refundLastJob } from "@/lib/jobs";
import { TOOLS, type ToolSlug } from "@/lib/site";
import { errorResponse } from "@/lib/files";

export const runtime = "nodejs";

const KNOWN_TOOLS = new Set(TOOLS.map((t) => t.slug));

export async function POST(req: Request) {
  let tool = "";
  try {
    tool = (await req.json())?.tool ?? "";
  } catch {
    return errorResponse("Invalid request.", 400);
  }
  if (typeof tool !== "string" || !KNOWN_TOOLS.has(tool as ToolSlug)) {
    return errorResponse("Unknown tool.", 400);
  }
  const { dbUser } = await getCurrentUser();
  if (!dbUser) return Response.json({ ok: true, refunded: false });
  const refunded = await refundLastJob(dbUser.id, tool as ToolSlug);
  return Response.json({ ok: true, refunded });
}
