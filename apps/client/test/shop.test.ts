// T19: the shop screen model, the shop flow's pure helpers, the shop transitions, the turntable
// preview and the shop API calls.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CATALOG, FOUNDER_PACK, type CatalogResponse, type MeResponse } from '@one-job/shared';
import { createApi } from '../src/app/api';
import { practiceLine } from '../src/app/practice';
import { maskToWear, offlineCatalog, purchaseLanded, shopError } from '../src/app/shop-flow';
import { transition, type Screen } from '../src/app/state';
import { emptyAssets } from '../src/render/assets';
import { TURN_SECONDS, createPreview, turntableAngle } from '../src/render/preview';
import { lootBonusLabel, shopModel, type ShopView } from '../src/ui/screens/shop';
import { realAssets } from './glb';

const catalog = (week = 1): CatalogResponse => ({
  currency: 'usd',
  items: CATALOG.map((i) => ({
    id: i.id,
    kind: i.kind,
    name: i.name,
    tier: i.tier,
    priceCents: i.priceCents,
    lootCost: i.lootCost,
    contents: [...(i.contents ?? [])],
    onSale: (i.priceCents !== null || i.lootCost !== null) && (i.lastWeek ?? 99) >= week,
  })),
});

const profile = (o: Partial<MeResponse> = {}): MeResponse => ({
  id: '6f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f',
  kind: 'email',
  displayName: 'Crew 0001',
  email: 'crew@example.com',
  friendCode: 'ABCDEF',
  loot: 0,
  isFounder: false,
  inventory: [],
  equipped: { mask: null },
  nameChangeableAt: null,
  ...o,
});

const owns = (...ids: string[]): MeResponse['inventory'] =>
  ids.map((itemId) => ({ itemId, source: 'loot', acquiredAt: '2026-11-30T00:00:00.000Z' }));

const view = (o: Partial<ShopView> = {}): ShopView => ({
  catalog: catalog(),
  me: profile(),
  canBuyWithMoney: true,
  selected: 'balaclava',
  busy: null,
  status: '',
  error: false,
  lootBonus: 'none',
  ...o,
});

const card = (v: ShopView, id: string) => {
  const c = shopModel(v).cards.find((x) => x.id === id);
  if (c === undefined) throw new Error(`no card ${id}`);
  return c;
};

describe('shop model', () => {
  it('shows every mask, the default worn, and the Loot balance', () => {
    const m = shopModel(view({ me: profile({ loot: 1_234 }) }));
    expect(m.cards).toHaveLength(16);
    expect(m.loot).toBe('1,234 Loot');
    expect(card(view(), 'balaclava')).toMatchObject({ price: 'Equipped', equipped: true });
    expect(m.previewName).toBe('Plain Balaclava');
  });

  it('prices Loot masks, and says how much more Loot is needed', () => {
    const poor = card(view({ me: profile({ loot: 1_000 }) }), 'hockey');
    expect(poor).toMatchObject({ price: '1,500 Loot', disabled: true, note: '500 more Loot' });
    const rich = card(view({ me: profile({ loot: 1_500 }) }), 'hockey');
    expect(rich).toMatchObject({ action: { kind: 'loot', cost: 1_500 }, disabled: false });
  });

  it('prices paid masks, and only where money can be taken', () => {
    expect(card(view(), 'tiger')).toMatchObject({
      price: '$2.99',
      action: { kind: 'money', cents: 299 },
      disabled: false,
    });
    expect(card(view(), 'mirror').price).toBe('$4.99');
    expect(card(view({ canBuyWithMoney: false }), 'tiger')).toMatchObject({
      label: 'On our site',
      disabled: true,
    });
  });

  it('asks guests to sign in before buying', () => {
    const guest = profile({ kind: 'guest', email: null, loot: 5_000 });
    expect(card(view({ me: guest }), 'hockey').action).toEqual({ kind: 'signIn' });
    expect(card(view({ me: guest }), 'tiger').action).toEqual({ kind: 'signIn' });
  });

  it('marks owned and equipped masks', () => {
    const me = profile({ inventory: owns('tiger', 'hockey'), equipped: { mask: 'tiger' } });
    expect(card(view({ me }), 'tiger')).toMatchObject({ price: 'Equipped', disabled: true });
    expect(card(view({ me }), 'hockey')).toMatchObject({
      price: 'Owned',
      action: { kind: 'equip' },
      disabled: false,
    });
    expect(card(view({ me }), 'balaclava').action).toEqual({ kind: 'equip' });
  });

  it('sells founder masks only in the pack, and the pack only in weeks 1–8', () => {
    expect(card(view(), 'blueprint')).toMatchObject({ price: 'Founder Pack', disabled: true });
    expect(shopModel(view()).founder).toMatchObject({
      price: '$9.99',
      masks: 'Blueprint, Safecracker, Vault Dial',
      action: { kind: 'money', cents: 999 },
    });
    expect(shopModel(view({ catalog: catalog(9) })).founder).toBeNull();
    const founder = profile({
      inventory: owns(FOUNDER_PACK, 'blueprint', 'safecracker', 'vault-dial'),
    });
    expect(shopModel(view({ catalog: catalog(9), me: founder })).founder).toMatchObject({
      owned: true,
      disabled: true,
    });
  });

  it('locks every button while something is in flight', () => {
    const v = view({ busy: 'tiger', me: profile({ loot: 9_999, inventory: owns('hockey') }) });
    for (const c of shopModel(v).cards) expect(c.disabled, c.id).toBe(true);
    expect(shopModel(v).founder?.disabled).toBe(true);
  });

  it('shows loading and offline states', () => {
    expect(shopModel(view({ catalog: null })).loading).toBe(true);
    const offline = shopModel(view({ catalog: offlineCatalog(), me: null }));
    expect(offline.loot).toBe('Offline');
    expect(offline.cards.filter((c) => !c.disabled)).toEqual([]);
  });

  it('labels the +100 Loot button', () => {
    expect(lootBonusLabel('offer')).toBe('+100 Loot');
    expect(lootBonusLabel('limit')).toBe('Come back tomorrow');
  });
});

describe('shop flow helpers', () => {
  it('knows when a Stripe purchase has landed on the profile', () => {
    expect(purchaseLanded(profile(), 'tiger')).toBe(false);
    expect(purchaseLanded(profile({ inventory: owns('tiger') }), 'tiger')).toBe(true);
    expect(purchaseLanded(profile({ inventory: owns('blueprint') }), FOUNDER_PACK)).toBe(false);
    const pack = owns(FOUNDER_PACK, 'blueprint', 'safecracker', 'vault-dial');
    expect(purchaseLanded(profile({ inventory: pack }), FOUNDER_PACK)).toBe(true);
    expect(purchaseLanded(null, 'tiger')).toBe(false);
  });

  it('wears the mask bought, or a pack’s first mask', () => {
    expect(maskToWear('tiger')).toBe('tiger');
    expect(maskToWear(FOUNDER_PACK)).toBe('blueprint');
    expect(maskToWear('nope')).toBeNull();
  });

  it('explains server refusals', () => {
    expect(shopError('not_enough_loot')).toBe('Not enough Loot yet.');
    expect(shopError('not_configured')).toBe('Payments are not set up yet.');
    expect(shopError('weird')).toBe('Something went wrong. Try again.');
  });

  it('shows the Loot a dry run earned on the results line', () => {
    const base = { improved: true, verified: false, best: { score: 1, ticks: 1 }, rank: 3 };
    expect(practiceLine({ ...base, lootEarned: 20 })).toBe(
      'On the practice board at #3 · +20 Loot',
    );
    expect(practiceLine({ ...base, lootEarned: 0 })).toBe('On the practice board at #3');
  });
});

describe('shop screens', () => {
  it('opens from the title or week and goes back where it came from', () => {
    const fromTitle = transition({ name: 'title' }, { type: 'shop' });
    expect(fromTitle).toEqual({ name: 'shop', back: { name: 'title' }, checkout: null });
    expect(transition(fromTitle, { type: 'back' })).toEqual({ name: 'title' });
    const fromWeek = transition({ name: 'week' }, { type: 'shop' });
    expect(transition(fromWeek, { type: 'back' })).toEqual({ name: 'week' });
  });

  it('goes to the sign-in gate and back to the shop', () => {
    const shop: Screen = { name: 'shop', back: { name: 'week' }, checkout: null };
    const gate = transition(shop, { type: 'signIn' });
    expect(gate).toEqual({ name: 'signIn', back: shop, then: 'back' });
    expect(transition(gate, { type: 'signedIn' })).toEqual(shop);
  });

  it('opens the shop when Stripe sends the player back', () => {
    const checkout = { status: 'success', itemId: 'tiger' } as const;
    expect(transition({ name: 'title' }, { type: 'checkoutReturned', checkout })).toEqual({
      name: 'shop',
      back: { name: 'title' },
      checkout,
    });
    // Signing in from a shop visit that came back from Stripe does not poll again.
    const back = transition(
      { name: 'shop', back: { name: 'title' }, checkout },
      { type: 'signIn' },
    );
    expect(back).toMatchObject({ back: { checkout: null } });
  });
});

describe('character preview', () => {
  const fakeRenderer = () => ({
    domElement: { classList: { add: vi.fn() } } as unknown as HTMLCanvasElement,
    render: vi.fn<(s: THREE.Scene, c: THREE.Camera) => void>(),
    dispose: vi.fn(),
  });
  const fakeRaf = () => {
    const queue: ((ms: number) => void)[] = [];
    return {
      raf: (cb: (ms: number) => void) => queue.push(cb),
      caf: vi.fn(),
      step: (ms: number) => queue.shift()?.(ms),
    };
  };

  it('turns once every TURN_SECONDS', () => {
    expect(turntableAngle(0)).toBe(0);
    expect(turntableAngle(TURN_SECONDS / 4)).toBeCloseTo(Math.PI / 2);
    expect(turntableAngle(TURN_SECONDS * 3 + 1)).toBeCloseTo(turntableAngle(1));
  });

  it('turns the crew model wearing the chosen mask, and swaps masks', async () => {
    const assets = await realAssets();
    const r = fakeRenderer();
    const f = fakeRaf();
    const p = createPreview(assets, 'tiger', { renderer: r, raf: f.raf, caf: f.caf });
    f.step(0);
    f.step(TURN_SECONDS * 250);
    expect(r.render).toHaveBeenCalledTimes(2);
    const scene = r.render.mock.calls[1]?.[0];
    const masks = (): string[] => {
      const out: string[] = [];
      scene?.traverse((o) => o.name.startsWith('mask:') && out.push(o.name));
      return out;
    };
    expect(masks()).toEqual(['mask:tiger']);
    p.setMask('vault-dial');
    expect(p.maskId).toBe('vault-dial');
    expect(masks()).toEqual(['mask:vault-dial']);
    p.dispose();
    expect(f.caf).toHaveBeenCalled();
    expect(r.dispose).toHaveBeenCalled();
  });

  it('shows a placeholder without models', () => {
    const r = fakeRenderer();
    const f = fakeRaf();
    const p = createPreview(emptyAssets(), 'tiger', { renderer: r, raf: f.raf, caf: f.caf });
    f.step(16);
    expect(r.render).toHaveBeenCalledTimes(1);
    p.setMask('hockey');
    p.dispose();
  });
});

describe('shop API calls', () => {
  it('sends the shop requests with the session and parses the answers', async () => {
    const calls: { url: string; method: string; body: unknown }[] = [];
    const answers: Record<string, unknown> = {
      '/shop/catalog': catalog(),
      '/shop/buy-with-loot': profile({ inventory: owns('hockey') }),
      '/shop/checkout': { url: 'https://checkout.stripe.test/pay/cs_1' },
      '/rewards/claim': { granted: 100, loot: 300, remaining: 2 },
      '/me/equip': profile({ equipped: { mask: 'hockey' } }),
    };
    const api = createApi({
      baseUrl: 'http://api.test',
      token: () => 'tok',
      fetch: (input, init) => {
        const url = String(input).replace('http://api.test', '');
        calls.push({
          url,
          method: init?.method ?? 'GET',
          body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
        });
        return Promise.resolve(new Response(JSON.stringify(answers[url]), { status: 200 }));
      },
    });
    expect((await api.catalog()).items).toHaveLength(17);
    expect((await api.buyWithLoot('hockey')).inventory[0]?.itemId).toBe('hockey');
    expect((await api.checkout('tiger')).url).toContain('checkout.stripe.test');
    expect((await api.claimReward()).remaining).toBe(2);
    expect((await api.equip('hockey')).equipped.mask).toBe('hockey');
    expect(calls.map((c) => [c.method, c.url, c.body])).toEqual([
      ['GET', '/shop/catalog', undefined],
      ['POST', '/shop/buy-with-loot', { itemId: 'hockey' }],
      ['POST', '/shop/checkout', { itemId: 'tiger' }],
      ['POST', '/rewards/claim', { placement: 'loot' }],
      ['POST', '/me/equip', { slot: 'mask', itemId: 'hockey' }],
    ]);
  });
});
