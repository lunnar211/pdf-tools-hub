import { prisma } from "@/lib/prisma";
import { verifyPaddleSignature, verifyTransactionPremium, verifySubscriptionPremium } from "@/lib/paddle";
import { logError } from "@/lib/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Paddle webhook: signature-verified (SDK), idempotent via WebhookEvent.eventId
// unique (a duplicate event id answers 200 "ignored"), and NEVER trusts a
// client claim. Premium is granted ONLY after the price/product and the
// amount/currency are verified server-side against PADDLE_PRICE_ID and the
// price fetched from Paddle (M1), and only for status "active" — trialing
// is not an offer here, so it never grants Premium. Only customer id, plan,
// status, and invoice/transaction ids are stored — never card data.
export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get("paddle-signature");
  const valid = await verifyPaddleSignature(body, signature);
  if (!valid) return Response.json({ error: "Invalid signature." }, { status: 400 });
  let event: { event_id: string; event_type: string; data: Record<string, unknown> };
  try {
    event = JSON.parse(body);
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  // L4: malformed events are a 400, not a 500 — a missing event_id used to
  // make WebhookEvent.create throw a non-P2002 error, so Paddle retried
  // the event forever.
  if (
    typeof event?.event_id !== "string" ||
    !event.event_id ||
    typeof event?.event_type !== "string" ||
    !event.event_type ||
    typeof event?.data !== "object" ||
    event.data === null ||
    Array.isArray(event.data)
  ) {
    return Response.json({ error: "Malformed webhook event." }, { status: 400 });
  }
  if (!prisma) return Response.json({ error: "Database not configured." }, { status: 503 });
  try {
    await prisma.webhookEvent.create({
      data: { provider: "PADDLE", eventId: event.event_id, eventType: event.event_type, processedAt: new Date() },
    });
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "P2002") return Response.json({ ok: true, ignored: true });
    throw e;
  }
  try {
    await handleEvent(event.event_type, event.data);
  } catch (err) {
    await logError("paddle-webhook", err instanceof Error ? err.message : "webhook handler failed", "/api/webhooks/paddle");
    // Still 200: the event is recorded; a handler bug must not make Paddle
    // retry forever. The error log surfaces it in /admin/logs.
  }
  return Response.json({ ok: true });
}

async function resolveUserId(data: Record<string, unknown>): Promise<string | null> {
  if (!prisma) return null;
  const custom = data.custom_data as Record<string, unknown> | undefined;
  // Supabase re-key: prefer the Supabase user id (resolves via the
  // supabaseId column, so a buyer is found even if their Prisma id ever
  // changes), then the legacy Prisma userId, then customer/subscription.
  // custom_data comes from a signature-verified Paddle webhook, never from
  // a client — but the id inside it is still verified against the DB
  // (L4): an unknown id is skipped, never trusted into a grant.
  if (typeof custom?.supabaseId === "string") {
    const bySupabase = await prisma.user.findUnique({ where: { supabaseId: custom.supabaseId } }).catch(() => null);
    if (bySupabase) return bySupabase.id;
  }
  if (typeof custom?.userId === "string") {
    const byId = await prisma.user.findUnique({ where: { id: custom.userId } }).catch(() => null);
    if (byId) return byId.id;
  }
  const customerId = data.customer_id as string | undefined;
  const subId = (data.subscription_id as string | undefined) ?? (data.id as string | undefined);
  if (customerId) {
    const sub = await prisma.subscription.findFirst({ where: { customerId } });
    if (sub) return sub.userId;
  }
  if (subId) {
    const sub = await prisma.subscription.findUnique({ where: { subscriptionId: subId } });
    if (sub) return sub.userId;
  }
  return null;
}

async function handleEvent(type: string, data: Record<string, unknown>) {
  if (!prisma) return;
  if (type === "transaction.completed") {
    const userId = await resolveUserId(data);
    if (!userId) return;
    const totals = data.details as { totals?: { total?: string; currency_code?: string } } | undefined;
    const amount = parseInt(totals?.totals?.total ?? "0", 10) || 0;
    const currency = totals?.totals?.currency_code ?? "USD";
    await prisma.payment.upsert({
      where: { transactionId: String(data.id) },
      create: {
        userId,
        provider: "PADDLE",
        transactionId: String(data.id),
        invoiceId: (data.invoice_id as string | undefined) ?? null,
        amount,
        currency,
        status: String(data.status ?? "completed"),
      },
      update: { status: String(data.status ?? "completed") },
    });
    const subscriptionId = data.subscription_id as string | undefined;
    if (subscriptionId) {
      // M1: Premium only when the transaction is verified as the real
      // Premium price. An unverified transaction still records the
      // payment above, but grants nothing.
      const verified = await verifyTransactionPremium(data);
      if (!verified) {
        await logError("paddle-webhook", `transaction ${String(data.id)} did not verify as the Premium price; Premium not granted`, "/api/webhooks/paddle");
        return;
      }
      await prisma.subscription.upsert({
        where: { subscriptionId },
        create: {
          userId,
          provider: "PADDLE",
          customerId: String(data.customer_id ?? ""),
          subscriptionId,
          plan: "PREMIUM",
          status: "active",
        },
        update: { status: "active", plan: "PREMIUM" },
      });
      await prisma.user.update({ where: { id: userId }, data: { plan: "PREMIUM" } });
    }
    return;
  }
  if (type === "subscription.created" || type === "subscription.updated" || type === "subscription.canceled") {
    const userId = await resolveUserId(data);
    if (!userId) return;
    const status = String(data.status ?? "");
    const period = data.current_billing_period as { ends_at?: string } | undefined;
    // M1: only status "active" grants Premium, and only when the
    // subscription's price verifies as PADDLE_PRICE_ID. Trialing is not
    // an intentional offer here, past_due is not paid — both stay FREE.
    let plan: "PREMIUM" | "FREE" = "FREE";
    if (status === "active" && (await verifySubscriptionPremium(data))) {
      plan = "PREMIUM";
    }
    await prisma.subscription.upsert({
      where: { subscriptionId: String(data.id) },
      create: {
        userId,
        provider: "PADDLE",
        customerId: String(data.customer_id ?? ""),
        subscriptionId: String(data.id),
        plan,
        status,
        currentPeriodEnd: period?.ends_at ? new Date(period.ends_at) : null,
      },
      update: {
        status,
        plan,
        currentPeriodEnd: period?.ends_at ? new Date(period.ends_at) : null,
      },
    });
    await prisma.user.update({ where: { id: userId }, data: { plan } });
  }
}
