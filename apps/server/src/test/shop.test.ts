// The shop: catalog, buying with Loot (never below zero), checkout, equipping only owned masks.
import { beforeEach, describe, expect, it } from 'vitest';
import { CatalogResponse, CheckoutResponse, FOUNDER_PACK } from '@one-job/shared';
import { checkoutForm } from '../shop/stripe';
import { bearer, newGuest, newMember, testEnv, useTestApp } from './helpers';
import { expectError, seedTinyWeek } from './ranked-helpers';
import { fakeStripe, lootOf, me, ownedIds, postAs, setLoot, type FakeStripe } from './shop-helpers';
import { MON } from './weeks-helpers';

const stripe: FakeStripe = fakeStripe();
const t = useTestApp({ overrides: { stripe } });
beforeEach(() => {
  stripe.sessions.length = 0;
});

describe('GET /shop/catalog', () => {
  it('lists every item with prices, and stops selling the Founder Pack after week 8', async () => {
    await seedTinyWeek(t);
    const g = await newGuest(t.app);
    const get = async () => {
      const res = await t.app.inject({ url: '/shop/catalog', headers: bearer(g.token) });
      expect(res.statusCode, res.body).toBe(200);
      return CatalogResponse.parse(res.json());
    };
    const cat = await get();
    expect(cat.currency).toBe('usd');
    const byId = new Map(cat.items.map((i) => [i.id, i]));
    expect(byId.get('hockey')).toMatchObject({ lootCost: 1500, priceCents: null, onSale: true });
    expect(byId.get('tiger')).toMatchObject({ priceCents: 299, onSale: true });
    expect(byId.get(FOUNDER_PACK)).toMatchObject({ priceCents: 999, onSale: true });
    expect(byId.get(FOUNDER_PACK)?.contents).toHaveLength(3);
    expect(byId.get('balaclava')?.onSale).toBe(false); // free, everyone has it

    // Past the seeded 4-week schedule no week is current, so the pack is not on sale (the
    // week-number cut-off itself is covered by onSale() in packages/shared).
    t.clock.now = MON + 29 * 86_400_000;
    expect((await get()).items.find((i) => i.id === FOUNDER_PACK)?.onSale).toBe(false);
  });

  it('needs a session', async () => {
    expectError(await t.app.inject({ url: '/shop/catalog' }), 401, 'unauthorized');
  });
});

describe('POST /shop/buy-with-loot', () => {
  it('spends Loot, grants the mask and refuses a second purchase', async () => {
    const m = await newMember(t, 'buyer@example.com');
    await setLoot(t, m.user.id, 1_600);
    const after = me(await postAs(t, m.token, '/shop/buy-with-loot', { itemId: 'hockey' }));
    expect(after.loot).toBe(100);
    expect(after.inventory.map((i) => i.itemId)).toEqual(['hockey']);
    expect(after.inventory[0]?.source).toBe('loot');
    expectError(
      await postAs(t, m.token, '/shop/buy-with-loot', { itemId: 'hockey' }),
      409,
      'already_owned',
    );
    expect(await lootOf(t, m.user.id)).toBe(100);
  });

  it('never lets Loot go negative', async () => {
    const m = await newMember(t, 'short@example.com');
    await setLoot(t, m.user.id, 1_499);
    expectError(
      await postAs(t, m.token, '/shop/buy-with-loot', { itemId: 'hockey' }),
      409,
      'not_enough_loot',
    );
    expect(await lootOf(t, m.user.id)).toBe(1_499);
    expect(await ownedIds(t, m.user.id)).toEqual([]);

    // Racing purchases of two masks with Loot for one: exactly one goes through.
    await setLoot(t, m.user.id, 2_000);
    const results = await Promise.all(
      ['hockey', 'paper-bag'].map((itemId) =>
        postAs(t, m.token, '/shop/buy-with-loot', { itemId }),
      ),
    );
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(await lootOf(t, m.user.id)).toBeGreaterThanOrEqual(0);
    expect(await ownedIds(t, m.user.id)).toHaveLength(1);

    // And the database itself refuses a negative balance.
    await expect(setLoot(t, m.user.id, -1)).rejects.toThrow();
  });

  it('refuses paid-only items, unknown items and guests', async () => {
    const m = await newMember(t, 'rich@example.com');
    await setLoot(t, m.user.id, 100_000);
    expectError(
      await postAs(t, m.token, '/shop/buy-with-loot', { itemId: 'tiger' }),
      409,
      'not_for_sale',
    );
    expectError(
      await postAs(t, m.token, '/shop/buy-with-loot', { itemId: 'nope' }),
      404,
      'not_found',
    );
    const g = await newGuest(t.app);
    expectError(
      await postAs(t, g.token, '/shop/buy-with-loot', { itemId: 'hockey' }),
      403,
      'forbidden',
    );
  });
});

describe('POST /shop/checkout', () => {
  it('creates a Stripe Checkout Session for the item at the catalog price', async () => {
    await seedTinyWeek(t);
    const m = await newMember(t, 'payer@example.com');
    const res = await postAs(t, m.token, '/shop/checkout', { itemId: 'gold-bar' });
    expect(res.statusCode, res.body).toBe(200);
    expect(CheckoutResponse.parse(res.json()).url).toBe(
      'https://checkout.stripe.test/pay/cs_test_1',
    );
    const s = stripe.sessions[0];
    expect(s).toMatchObject({ itemId: 'gold-bar', amountCents: 499, currency: 'usd' });
    expect(s?.userId).toBe(m.user.id);
    expect(s?.successUrl).toBe(
      'http://localhost:5173/?shop=success&item=gold-bar&session_id={CHECKOUT_SESSION_ID}',
    );
    expect(s?.cancelUrl).toBe('http://localhost:5173/?shop=cancel&item=gold-bar');

    const form = s === undefined ? null : checkoutForm(s);
    expect(form?.get('mode')).toBe('payment');
    expect(form?.get('client_reference_id')).toBe(m.user.id);
    expect(form?.get('line_items[0][price_data][unit_amount]')).toBe('499');
    expect(form?.get('metadata[item_id]')).toBe('gold-bar');
    expect(form?.has('automatic_tax[enabled]')).toBe(false);
    // Every item carries a product tax code (required with Stripe Managed Payments).
    expect(form?.get('line_items[0][price_data][product_data][tax_code]')).toBe('txcd_10201003');
    expect(
      s === undefined
        ? null
        : checkoutForm(s, false, 'txcd_10000000').get(
            'line_items[0][price_data][product_data][tax_code]',
          ),
    ).toBe('txcd_10000000');
    // With STRIPE_AUTOMATIC_TAX, Stripe Tax adds tax inside the listed price.
    const taxed = s === undefined ? null : checkoutForm(s, true);
    expect(taxed?.get('automatic_tax[enabled]')).toBe('true');
    expect(taxed?.get('line_items[0][price_data][tax_behavior]')).toBe('inclusive');
    expect(taxed?.get('line_items[0][price_data][unit_amount]')).toBe('499');
  });

  it('refuses Loot items, owned items, guests and the Founder Pack after week 8', async () => {
    await seedTinyWeek(t);
    const m = await newMember(t, 'picky@example.com');
    expectError(
      await postAs(t, m.token, '/shop/checkout', { itemId: 'hockey' }),
      409,
      'not_for_sale',
    );
    const g = await newGuest(t.app);
    expectError(await postAs(t, g.token, '/shop/checkout', { itemId: 'tiger' }), 403, 'forbidden');
    t.clock.now = MON + 29 * 86_400_000;
    expectError(
      await postAs(t, m.token, '/shop/checkout', { itemId: FOUNDER_PACK }),
      409,
      'not_for_sale',
    );
    expect(stripe.sessions).toHaveLength(0);
  });

  it('says payments are not set up without a Stripe key', async () => {
    await t.rebuild({ env: testEnv(), overrides: {} });
    const m = await newMember(t, 'nokey@example.com');
    expectError(
      await postAs(t, m.token, '/shop/checkout', { itemId: 'tiger' }),
      503,
      'not_configured',
    );
  });
});

describe('POST /me/equip', () => {
  it('equips owned masks and the default, never an unowned one', async () => {
    const m = await newMember(t, 'wearer@example.com');
    expectError(
      await postAs(t, m.token, '/me/equip', { slot: 'mask', itemId: 'tiger' }),
      403,
      'not_owned',
    );
    expect(me(await t.app.inject({ url: '/me', headers: bearer(m.token) })).equipped.mask).toBe(
      null,
    );

    await setLoot(t, m.user.id, 1_500);
    me(await postAs(t, m.token, '/shop/buy-with-loot', { itemId: 'hockey' }));
    expect(
      me(await postAs(t, m.token, '/me/equip', { slot: 'mask', itemId: 'hockey' })).equipped,
    ).toEqual({ mask: 'hockey' });
    // The default mask is always yours; it clears the slot.
    expect(
      me(await postAs(t, m.token, '/me/equip', { slot: 'mask', itemId: 'balaclava' })).equipped,
    ).toEqual({ mask: null });
    expect(
      me(await postAs(t, m.token, '/me/equip', { slot: 'mask', itemId: null })).equipped,
    ).toEqual({ mask: null });
  });

  it('refuses packs and unknown ids, and works for guests', async () => {
    const g = await newGuest(t.app);
    expectError(
      await postAs(t, g.token, '/me/equip', { slot: 'mask', itemId: FOUNDER_PACK }),
      400,
      'bad_request',
    );
    expectError(
      await postAs(t, g.token, '/me/equip', { slot: 'mask', itemId: 'nope' }),
      400,
      'bad_request',
    );
    expect(
      me(await postAs(t, g.token, '/me/equip', { slot: 'mask', itemId: null })).equipped,
    ).toEqual({ mask: null });
  });
});
