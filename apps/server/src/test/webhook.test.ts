// POST /webhooks/stripe: signature check over the raw body, idempotent grants by session id.
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { FOUNDER_PACK } from '@one-job/shared';
import { purchases, users } from '../db/schema';
import { signStripePayload, verifyStripeSignature } from '../shop/stripe';
import { newMember, testEnv, useTestApp } from './helpers';
import { expectError } from './ranked-helpers';
import { WEBHOOK_SECRET, checkoutEvent, ownedIds, sendWebhook } from './shop-helpers';

const t = useTestApp({ env: testEnv({ STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET }) });

describe('verifyStripeSignature', () => {
  const body = '{"id":"evt_1"}';
  const now = 1_800_000_000;

  it('accepts a fresh signature and any matching v1 among several', () => {
    const header = signStripePayload(body, 'sec', now);
    expect(verifyStripeSignature(body, header, 'sec', now)).toBe(true);
    const rolled = `${header},v1=${'0'.repeat(64)}`;
    expect(verifyStripeSignature(body, rolled, 'sec', now + 10)).toBe(true);
  });

  it('refuses a changed body, the wrong secret, an old timestamp and junk', () => {
    const header = signStripePayload(body, 'sec', now);
    expect(verifyStripeSignature(`${body} `, header, 'sec', now)).toBe(false);
    expect(verifyStripeSignature(body, header, 'other', now)).toBe(false);
    expect(verifyStripeSignature(body, header, 'sec', now + 301)).toBe(false);
    expect(verifyStripeSignature(body, undefined, 'sec', now)).toBe(false);
    expect(verifyStripeSignature(body, 't=abc,v1=xyz', 'sec', now)).toBe(false);
    expect(verifyStripeSignature(body, `t=${now}`, 'sec', now)).toBe(false);
  });
});

describe('POST /webhooks/stripe', () => {
  it('grants a paid item once, however often Stripe delivers the event', async () => {
    const m = await newMember(t, 'payer@example.com');
    const body = checkoutEvent({
      sessionId: 'cs_test_a',
      userId: m.user.id,
      itemId: 'tiger',
      amount: 299,
    });
    for (let i = 0; i < 3; i++) {
      const res = await sendWebhook(t, body);
      expect(res.statusCode, res.body).toBe(200);
    }
    // Concurrent redelivery too.
    await Promise.all([sendWebhook(t, body), sendWebhook(t, body)]);
    const rows = await t.db.select().from(purchases).where(eq(purchases.providerRef, 'cs_test_a'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: m.user.id,
      provider: 'stripe',
      itemId: 'tiger',
      amountCents: 299,
      currency: 'usd',
      status: 'paid',
    });
    expect(await ownedIds(t, m.user.id)).toEqual(['tiger']);
  });

  it('grants the Founder Pack masks and the Founder badge', async () => {
    const m = await newMember(t, 'founder@example.com');
    const body = checkoutEvent({
      sessionId: 'cs_test_f',
      userId: m.user.id,
      itemId: FOUNDER_PACK,
      amount: 999,
    });
    expect((await sendWebhook(t, body)).statusCode).toBe(200);
    expect(await ownedIds(t, m.user.id)).toEqual(
      [FOUNDER_PACK, 'blueprint', 'safecracker', 'vault-dial'].sort(),
    );
    const [u] = await t.db.select().from(users).where(eq(users.id, m.user.id));
    expect(u?.isFounder).toBe(true);
  });

  it('refuses a bad signature and grants nothing', async () => {
    const m = await newMember(t, 'forger@example.com');
    const body = checkoutEvent({
      sessionId: 'cs_x',
      userId: m.user.id,
      itemId: 'tiger',
      amount: 0,
    });
    const forged = signStripePayload(body, 'whsec_wrong', Math.floor(t.clock.now / 1000));
    expectError(await sendWebhook(t, body, forged), 400, 'invalid_token');
    expectError(await sendWebhook(t, body, 'garbage'), 400, 'invalid_token');
    // Signed, then tampered with.
    const good = signStripePayload(body, WEBHOOK_SECRET, Math.floor(t.clock.now / 1000));
    const tampered = body.replace('tiger', 'mirror');
    expectError(await sendWebhook(t, tampered, good), 400, 'invalid_token');
    expect(await ownedIds(t, m.user.id)).toEqual([]);
    expect(await t.db.select().from(purchases)).toHaveLength(0);
  });

  it('acknowledges events it does not act on', async () => {
    const m = await newMember(t, 'later@example.com');
    const o = { sessionId: 'cs_u', userId: m.user.id, itemId: 'tiger', amount: 299 };
    const unpaid = checkoutEvent(o, { paymentStatus: 'unpaid' });
    expect((await sendWebhook(t, unpaid)).statusCode).toBe(200);
    const other = checkoutEvent(o, { type: 'payment_intent.created' });
    expect((await sendWebhook(t, other)).statusCode).toBe(200);
    expect(await ownedIds(t, m.user.id)).toEqual([]);
    // The delayed payment arrives later and grants it.
    const paid = checkoutEvent(o, { type: 'checkout.session.async_payment_succeeded' });
    expect((await sendWebhook(t, paid)).statusCode).toBe(200);
    expect(await ownedIds(t, m.user.id)).toEqual(['tiger']);
  });

  it('answers 200 for a paid session it cannot place, so Stripe stops retrying', async () => {
    const body = checkoutEvent({
      sessionId: 'cs_lost',
      userId: '00000000-0000-4000-8000-000000000000',
      itemId: 'tiger',
      amount: 299,
    });
    expect((await sendWebhook(t, body)).statusCode).toBe(200);
    expect(await t.db.select().from(purchases)).toHaveLength(0);
  });

  it('is not configured without a webhook secret', async () => {
    await t.rebuild({ env: testEnv() });
    const res = await sendWebhook(t, '{}');
    expectError(res, 503, 'not_configured');
  });
});
