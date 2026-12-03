// POST /webhooks/stripe, charge.refunded: a full refund takes the items back, once and only those.
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { FOUNDER_PACK } from '@one-job/shared';
import { equipped, inventory, purchases, users } from '../db/schema';
import { HttpError } from '../http';
import { createStripe } from '../shop/stripe';
import { newMember, testEnv, useTestApp } from './helpers';
import { expectError } from './ranked-helpers';
import {
  WEBHOOK_SECRET,
  checkoutEvent,
  fakeStripe,
  ownedIds,
  postAs,
  refundEvent,
  sendWebhook,
} from './shop-helpers';

const t = useTestApp({ env: testEnv({ STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET }) });

describe('charge.refunded', () => {
  let stripe = fakeStripe();
  beforeEach(async () => {
    stripe = fakeStripe();
    await t.rebuild({ overrides: { stripe } });
  });

  /** Registers the session with the fake Stripe under `pi_<n>` and returns its "paid" event. */
  function sale(n: number, userId: string, itemId: string, amount = 299): string {
    const id = `cs_${n}`;
    stripe.payments.set(`pi_${n}`, {
      id,
      client_reference_id: userId,
      payment_status: 'paid',
      amount_total: amount,
      currency: 'usd',
      metadata: { item_id: itemId, user_id: userId },
    });
    return checkoutEvent({ sessionId: id, userId, itemId, amount });
  }

  async function deliver(body: string): Promise<void> {
    const res = await sendWebhook(t, body);
    expect(res.statusCode, res.body).toBe(200);
  }

  const statuses = async () =>
    (await t.db.select().from(purchases).orderBy(purchases.providerRef)).map((p) => p.status);

  it('removes and unequips the mask, which can then no longer be worn', async () => {
    const m = await newMember(t, 'back@example.com');
    await deliver(sale(1, m.user.id, 'tiger'));
    await deliver(sale(2, m.user.id, 'ghost'));
    const equip = () => postAs(t, m.token, '/me/equip', { slot: 'mask', itemId: 'tiger' });
    expect((await equip()).statusCode).toBe(200);

    await deliver(refundEvent('pi_1'));
    expect(await ownedIds(t, m.user.id)).toEqual(['ghost']);
    expect(await t.db.select().from(equipped)).toHaveLength(0);
    expect(await statuses()).toEqual(['refunded', 'paid']);
    expectError(await equip(), 403, 'not_owned');
  });

  it('leaves another equipped mask on', async () => {
    const m = await newMember(t, 'other@example.com');
    await deliver(sale(1, m.user.id, 'tiger'));
    await deliver(sale(2, m.user.id, 'ghost'));
    await postAs(t, m.token, '/me/equip', { slot: 'mask', itemId: 'ghost' });
    await deliver(refundEvent('pi_1'));
    expect((await t.db.select().from(equipped)).map((e) => e.itemId)).toEqual(['ghost']);
  });

  it('keeps the items on a partial refund', async () => {
    const m = await newMember(t, 'partial@example.com');
    await deliver(sale(1, m.user.id, 'tiger'));
    await deliver(refundEvent('pi_1', false));
    expect(await ownedIds(t, m.user.id)).toEqual(['tiger']);
    expect(await statuses()).toEqual(['paid']);
  });

  it('keeps the mask when one of two charges for it is refunded, not when both are', async () => {
    const m = await newMember(t, 'twice@example.com');
    await deliver(sale(1, m.user.id, 'tiger'));
    await deliver(sale(2, m.user.id, 'tiger'));
    await deliver(refundEvent('pi_2'));
    expect(await ownedIds(t, m.user.id)).toEqual(['tiger']);
    await deliver(refundEvent('pi_1'));
    expect(await ownedIds(t, m.user.id)).toEqual([]);
  });

  it('takes back the whole Founder Pack and the badge', async () => {
    const m = await newMember(t, 'exfounder@example.com');
    await deliver(sale(1, m.user.id, FOUNDER_PACK, 999));
    await deliver(refundEvent('pi_1'));
    expect(await ownedIds(t, m.user.id)).toEqual([]);
    const [u] = await t.db.select().from(users).where(eq(users.id, m.user.id));
    expect(u?.isFounder).toBe(false);
  });

  it('does not take an item that was a gift', async () => {
    const m = await newMember(t, 'gift@example.com');
    await t.db.insert(inventory).values({ userId: m.user.id, itemId: 'tiger', source: 'grant' });
    await deliver(sale(1, m.user.id, 'tiger'));
    await deliver(refundEvent('pi_1'));
    expect(await ownedIds(t, m.user.id)).toEqual(['tiger']);
  });

  it('a redelivered refund does not touch a later purchase of the same mask', async () => {
    const m = await newMember(t, 'again@example.com');
    await deliver(sale(1, m.user.id, 'tiger'));
    await deliver(refundEvent('pi_1'));
    await deliver(sale(2, m.user.id, 'tiger'));
    await deliver(refundEvent('pi_1'));
    expect(await ownedIds(t, m.user.id)).toEqual(['tiger']);
  });

  it('a paid event arriving after its refund grants nothing', async () => {
    const m = await newMember(t, 'late@example.com');
    const paid = sale(1, m.user.id, 'tiger');
    await deliver(refundEvent('pi_1'));
    await deliver(paid);
    expect(await ownedIds(t, m.user.id)).toEqual([]);
    expect(await statuses()).toEqual(['refunded']);
  });

  it('acknowledges refunds that are not ours', async () => {
    await deliver(refundEvent('pi_unknown'));
    await deliver(refundEvent(null));
    sale(1, '00000000-0000-4000-8000-000000000000', 'tiger');
    await deliver(refundEvent('pi_1'));
    expect(await t.db.select().from(purchases)).toHaveLength(0);
  });

  it('answers 5xx when Stripe cannot be asked, so the event is sent again', async () => {
    const m = await newMember(t, 'retry@example.com');
    await deliver(sale(1, m.user.id, 'tiger'));
    const find = stripe.findSessionByPayment;
    stripe.findSessionByPayment = () =>
      Promise.reject(new HttpError(502, 'upstream_unavailable', 'down'));
    expectError(await sendWebhook(t, refundEvent('pi_1')), 502, 'upstream_unavailable');
    expect(await ownedIds(t, m.user.id)).toEqual(['tiger']);
    stripe.findSessionByPayment = find;
    await deliver(refundEvent('pi_1'));
    expect(await ownedIds(t, m.user.id)).toEqual([]);
  });
});

describe('findSessionByPayment', () => {
  const answering = (status: number, body: unknown) => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fetchFn: typeof fetch = (url, init) => {
      calls.push({ url: url instanceof Request ? url.url : url.toString(), init });
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    };
    return { calls, stripe: createStripe('sk_test', fetchFn) };
  };

  it('asks for the session of the payment', async () => {
    const { calls, stripe } = answering(200, { data: [{ id: 'cs_1', payment_status: 'paid' }] });
    expect(await stripe.findSessionByPayment('pi_1')).toMatchObject({ id: 'cs_1' });
    expect(calls[0]?.url).toBe(
      'https://api.stripe.com/v1/checkout/sessions?payment_intent=pi_1&limit=1',
    );
    expect(calls[0]?.init).toMatchObject({
      method: 'GET',
      headers: { Authorization: 'Bearer sk_test' },
    });
  });

  it('is null without one, and throws when Stripe refuses', async () => {
    expect(await answering(200, { data: [] }).stripe.findSessionByPayment('pi_1')).toBeNull();
    await expect(
      answering(403, { error: { message: 'no' } }).stripe.findSessionByPayment('pi_1'),
    ).rejects.toMatchObject({ code: 'upstream_unavailable' });
  });
});
