// Shared setup for the shop, webhook and Loot tests: a fake Stripe, signed webhook events and
// direct balance tweaks.
import { eq, sql } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import { MeResponse, type StripeCheckoutSession } from '@one-job/shared';
import { inventory, users } from '../db/schema';
import type { CheckoutParams, StripeApi } from '../shop/stripe';
import { signStripePayload } from '../shop/stripe';
import { bearer, type TestHarness } from './helpers';

export const WEBHOOK_SECRET = 'whsec_test_secret';

export type FakeStripe = StripeApi & {
  sessions: CheckoutParams[];
  /** Sessions findSessionByPayment knows, by payment intent. */
  payments: Map<string, StripeCheckoutSession>;
};

export function fakeStripe(): FakeStripe {
  const sessions: CheckoutParams[] = [];
  const payments = new Map<string, StripeCheckoutSession>();
  return {
    sessions,
    payments,
    findSessionByPayment: (pi) => Promise.resolve(payments.get(pi) ?? null),
    createCheckoutSession(p) {
      sessions.push(p);
      const id = `cs_test_${sessions.length}`;
      return Promise.resolve({ id, url: `https://checkout.stripe.test/pay/${id}` });
    },
  };
}

export async function setLoot(t: TestHarness, userId: string, loot: number): Promise<void> {
  await t.db.update(users).set({ loot }).where(eq(users.id, userId));
}

export async function lootOf(t: TestHarness, userId: string): Promise<number> {
  const [row] = await t.db.select({ loot: users.loot }).from(users).where(eq(users.id, userId));
  return row?.loot ?? -1;
}

export async function ownedIds(t: TestHarness, userId: string): Promise<string[]> {
  const rows = await t.db
    .select({ id: inventory.itemId })
    .from(inventory)
    .where(eq(inventory.userId, userId))
    .orderBy(sql`${inventory.itemId}`);
  return rows.map((r) => r.id);
}

export function me(res: LightMyRequestResponse): MeResponse {
  expect(res.statusCode, res.body).toBe(200);
  return MeResponse.parse(res.json());
}

export const postAs = (t: TestHarness, token: string, url: string, payload: object = {}) =>
  t.app.inject({ method: 'POST', url, headers: bearer(token), payload });

/** A checkout.session.completed event as Stripe sends it (only the fields the server reads). */
export function checkoutEvent(
  o: { sessionId: string; userId: string; itemId: string; amount: number },
  extra: { type?: string; paymentStatus?: string } = {},
): string {
  return JSON.stringify({
    id: `evt_${o.sessionId}`,
    object: 'event',
    type: extra.type ?? 'checkout.session.completed',
    data: {
      object: {
        id: o.sessionId,
        object: 'checkout.session',
        client_reference_id: o.userId,
        payment_status: extra.paymentStatus ?? 'paid',
        amount_total: o.amount,
        currency: 'usd',
        metadata: { item_id: o.itemId, user_id: o.userId },
      },
    },
  });
}

/** A charge.refunded event for the payment `paymentIntent`. */
export function refundEvent(paymentIntent: string | null, refunded = true): string {
  return JSON.stringify({
    id: `evt_refund_${paymentIntent}`,
    object: 'event',
    type: 'charge.refunded',
    data: {
      object: { id: 'ch_1', object: 'charge', payment_intent: paymentIntent, refunded },
    },
  });
}

/** POST a raw webhook body, signed at the harness clock unless a signature is given. */
export function sendWebhook(t: TestHarness, body: string, signature?: string) {
  const sig = signature ?? signStripePayload(body, WEBHOOK_SECRET, Math.floor(t.clock.now / 1000));
  return t.app.inject({
    method: 'POST',
    url: '/webhooks/stripe',
    headers: { 'content-type': 'application/json', 'stripe-signature': sig },
    payload: body,
  });
}
