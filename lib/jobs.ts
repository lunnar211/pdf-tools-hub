// Job recording + daily quota counting. Best-effort: a DB failure must
// never break a conversion. Job rows older than 90 days are deleted by the
// cleanup route (documented retention policy); file contents are NEVER stored,
// only tool + status + a short input summary (filename, never content).
import { prisma } from "./prisma";

export async function recordJob(opts: {
  userId?: string | null;
  tool: string;
  status: "SUCCESS" | "FAILED";
  inputSummary?: string;
  errorCode?: string;
}): Promise<void> {
  if (!prisma) return;
  try {
    await prisma.job.create({
      data: {
        userId: opts.userId ?? null,
        tool: opts.tool,
        status: opts.status,
        inputSummary: opts.inputSummary?.slice(0, 200) ?? null,
        errorCode: opts.errorCode ?? null,
      },
    });
  } catch {
    // Never break the tool for a logging failure.
  }
}

export async function countJobsToday(userId: string): Promise<number> {
  if (!prisma) return 0;
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  try {
    // M8: only SUCCESSFUL conversions consume quota. FAILED rows are a
    // log, not a charge — a failed conversion must not burn a unit.
    return await prisma.job.count({ where: { userId, status: "SUCCESS", createdAt: { gte: start } } });
  } catch {
    return 0;
  }
}

/**
 * M8: atomically consume one signed-in quota unit as far as the stack
 * allows — the count check and the Job insert run in one DB transaction,
 * so two concurrent requests cannot both pass the gate and both charge.
 * Returns true when a unit was consumed, false when the quota is exhausted.
 * (Guest quota is already atomic via the Redis/memory counter in the gate.)
 */
export async function tryConsumeJob(
  userId: string,
  tool: string,
  quota: number,
  inputSummary?: string,
): Promise<boolean> {
  if (!prisma) return true;
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  try {
    return await prisma.$transaction(async (tx) => {
      const used = await tx.job.count({ where: { userId, status: "SUCCESS", createdAt: { gte: start } } });
      if (used >= quota) return false;
      await tx.job.create({
        data: { userId, tool, status: "SUCCESS", inputSummary: inputSummary?.slice(0, 200) ?? null },
      });
      return true;
    });
  } catch {
    return false;
  }
}

/**
 * M8: refund one previously charged unit — delete the most recent SUCCESS
 * Job row for this user/tool today. Used when a browser conversion that
 * was already charged reports failure (POST /api/usage/refund). Guests
 * cannot be refunded this way (their counter is per-IP); the row delete
 * is best-effort and never throws.
 */
export async function refundLastJob(userId: string, tool: string): Promise<boolean> {
  if (!prisma) return false;
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  try {
    const row = await prisma.job.findFirst({
      where: { userId, tool, status: "SUCCESS", createdAt: { gte: start } },
      orderBy: { createdAt: "desc" },
    });
    if (!row) return false;
    await prisma.job.delete({ where: { id: row.id } });
    return true;
  } catch {
    return false;
  }
}

// Record a job for the currently signed-in user (resolved by Supabase
// session -> Prisma row via supabaseId/email).
// Guests produce no row (userId stays null via recordJob callers); this helper
// simply no-ops for guests or when the DB is unset.
export async function recordCurrentUserJob(tool: string, status: "SUCCESS" | "FAILED", inputSummary?: string): Promise<void> {
  if (!prisma) return;
  try {
    const { getCurrentUser } = await import("./supabase/server");
    const { dbUser } = await getCurrentUser();
    if (!dbUser) return;
    await recordJob({ userId: dbUser.id, tool, status, inputSummary });
  } catch {
    // never break the tool
  }
}

// Retention: delete Job rows older than 90 days. Returns rows deleted (0 when DB unset).
export async function cleanupOldJobs(): Promise<number> {
  if (!prisma) return 0;
  const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const res = await prisma.job.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return res.count;
}
