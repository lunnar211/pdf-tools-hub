// Paddle Billing (merchant of record). Sandbox first: PADDLE_ENV=sandbox.
// Never store card data; only customer id, plan, status, invoice/transaction ids.
// Env: PADDLE_API_KEY, PADDLE_WEBHOOK_SECRET, PADDLE_PRICE_ID, PADDLE_ENV.
import { Paddle, Environment } from "@paddle/paddle-node-sdk";
import { prisma } from "./prisma";

export function paddleConfigured(): boolean {
  return Boolean(process.env.PADDLE_API_KEY && process.env.PADDLE_PRICE_ID);
}

export function getPaddle(): Paddle | null {
  const key = process.env.PADDLE_API_KEY;
  if (!key) return null;
  const env = process.env.PADDLE_ENV === "production" ? Environment.production : Environment.sandbox;
  return new Paddle(key, { environment: env });
}

/** Expected Premium price, fetched server-to-server from Paddle. Null when unconfigured/unreachable. */
export async function getExpectedPremiumPrice(): Promise<{ amount: number; currency: string } | null> {
  const paddle = getPaddle();
  const priceId = process.env.PADDLE_PRICE_ID;
  if (!paddle || !priceId) return null;
  try {
    const price = await paddle.prices.get(priceId);
    const unit = (price as unknown as { unitPrice?: { amount?: string | number; currencyCode?: string } }).unitPrice;
    const amount = Number(unit?.amount ?? NaN);
    const currency = unit?.currencyCode ?? "";
    if (!Number.isFinite(amount) || !currency) return null;
    return { amount, currency };
  } catch {
    return null;
  }
}

type PaddleItem = { price?: { id?: string }; quantity?: number };

function itemsPriceMatches(data: Record<string, unknown>): boolean | null {
  const items = data.items as PaddleItem[] | undefined;
  if (!Array.isArray(items) || items.length === 0) return null; // cannot tell from the payload
  const expected = process.env.PADDLE_PRICE_ID;
  return items.some((it) => it?.price?.id === expected);
}

function totalsOf(data: Record<string, unknown>): { total: number; currency: string } | null {
  const details = data.details as { totals?: { total?: string; currency_code?: string } } | undefined;
  const total = parseInt(details?.totals?.total ?? "", 10);
  const currency = details?.totals?.currency_code ?? "";
  if (!Number.isFinite(total) || !currency) return null;
  return { total, currency };
}

/**
 * M1: verify a transaction.completed payload really is a Premium purchase
 * before any plan is granted. Checks, in order: the price id on the items
 * (or a server-to-server transaction lookup when the payload has no items),
 * then totals.total/currency against the price fetched from Paddle.
 * Returns false when anything is unverifiable — fail closed, never grant.
 */
export async function verifyTransactionPremium(data: Record<string, unknown>): Promise<boolean> {
  const expected = process.env.PADDLE_PRICE_ID;
  if (!expected) return false;
  let priceOk = itemsPriceMatches(data);
  if (priceOk === null) {
    // No items in the payload: look the transaction up server-to-server.
    const paddle = getPaddle();
    const id = typeof data.id === "string" ? data.id : "";
    if (!paddle || !id) return false;
    try {
      const tx = await paddle.transactions.get(id);
      const txItems = (tx as unknown as { items?: PaddleItem[] }).items;
      priceOk = Array.isArray(txItems) ? txItems.some((it) => it?.price?.id === expected) : false;
    } catch {
      return false;
    }
  }
  if (!priceOk) return false;
  const totals = totalsOf(data);
  if (!totals) return false;
  const expectedPrice = await getExpectedPremiumPrice();
  if (!expectedPrice) return false;
  if (totals.currency !== expectedPrice.currency) return false;
  // Paddle totals are in the smallest currency unit; the price's unit
  // price is too. Quantity is 1 for this checkout, but honour it anyway.
  const items = data.items as PaddleItem[] | undefined;
  const qty = Array.isArray(items) ? items.reduce((s, it) => s + (it?.quantity ?? 1), 0) : 1;
  return totals.total === expectedPrice.amount * qty;
}

/**
 * M1: verify a subscription payload really is the Premium price before
 * granting PREMIUM. Prefers the items on the payload; falls back to a
 * server-to-server subscription lookup.
 */
export async function verifySubscriptionPremium(data: Record<string, unknown>): Promise<boolean> {
  const expected = process.env.PADDLE_PRICE_ID;
  if (!expected) return false;
  const priceOk = itemsPriceMatches(data);
  if (priceOk !== null) return priceOk;
  const paddle = getPaddle();
  const id = typeof data.id === "string" ? data.id : "";
  if (!paddle || !id) return false;
  try {
    const sub = await paddle.subscriptions.get(id);
    const subItems = (sub as unknown as { items?: PaddleItem[] }).items;
    return Array.isArray(subItems) ? subItems.some((it) => it?.price?.id === expected) : false;
  } catch {
    return false;
  }
}

export async function createCheckoutUrl(opts: { email: string; userId: string; supabaseId?: string }): Promise<string | null> {
  const paddle = getPaddle();
  const priceId = process.env.PADDLE_PRICE_ID;
  if (!paddle || !priceId) return null;
  // L5: reuse the Paddle customer already stored for this user instead of
  // minting a duplicate customer on every checkout click.
  let customerId: string | undefined;
  if (prisma) {
    try {
      const existing = await prisma.subscription.findFirst({
        where: { userId: opts.userId },
        orderBy: { createdAt: "desc" },
        select: { customerId: true },
      });
      if (existing?.customerId) customerId = existing.customerId;
    } catch {
      // fall through to creating a customer
    }
  }
  if (!customerId) {
    try {
      const customer = await paddle.customers.create({ email: opts.email });
      customerId = customer.id;
    } catch {
      customerId = undefined;
    }
  }
  const tx = await paddle.transactions.create({
    items: [{ priceId, quantity: 1 }],
    ...(customerId ? { customerId } : {}),
    customData: { userId: opts.userId, supabaseId: opts.supabaseId ?? null, site: "pdf-tools-hub" },
  });
  return tx.checkout?.url ?? null;
}

// Verify a Paddle webhook signature with the SDK. Returns false (never throws)
// for a bad/missing signature so the route can answer 400 cleanly.
export async function verifyPaddleSignature(body: string, signature: string | null): Promise<boolean> {
  const paddle = getPaddle();
  const secret = process.env.PADDLE_WEBHOOK_SECRET;
  if (!paddle || !secret || !signature) return false;
  try {
    return await paddle.webhooks.isSignatureValid(body, secret, signature);
  } catch {
    return false;
  }
}
