// The shop screen's side effects: loading the catalog and a fresh profile, the turntable preview,
// buying with Loot (then wearing it), buying with money through the platform (Stripe Checkout on
// the site build), equipping, the +100 Loot rewarded ad (through the ad director), and coming
// back from Checkout: GET /me is polled until the purchase lands, then it is put on
// (docs/spec-money.md "Stripe flow" step 5). The server decides everything; this only asks.
import {
  CATALOG,
  catalogItem,
  grantsOf,
  type CatalogResponse,
  type MeResponse,
} from '@one-job/shared';
import { createPreview, type Preview } from '../render/preview';
import {
  equippedMask,
  ownedSet,
  renderShop,
  shopModel,
  type CardAction,
  type ShopView,
} from '../ui/screens/shop';
import { asApiError } from './api';
import type { AppCtx, Cleanup } from './context';
import { offerLootBonus, watchLootBonus } from './loot-bonus';
import type { CheckoutReturn, Screen } from './state';

export const POLL_MS = 2_000;
/** About a minute of polling; Stripe's webhook normally lands within seconds. */
export const POLL_TRIES = 30;

/** The catalog as shipped, for showing the shop while the server is out of reach. */
export function offlineCatalog(): CatalogResponse {
  return {
    currency: 'usd',
    items: CATALOG.map((i) => ({
      id: i.id,
      kind: i.kind,
      name: i.name,
      tier: i.tier,
      priceCents: i.priceCents,
      lootCost: i.lootCost,
      contents: [...(i.contents ?? [])],
      onSale: false,
    })),
  };
}

export function shopError(code: string): string {
  if (code === 'not_enough_loot') return 'Not enough Loot yet.';
  if (code === 'already_owned') return 'You already own that.';
  if (code === 'not_for_sale') return 'That is not for sale right now.';
  if (code === 'not_owned') return 'You do not own that mask.';
  if (code === 'not_configured') return 'Payments are not set up yet.';
  if (code === 'forbidden') return 'Sign in first.';
  if (code === 'network') return 'Offline: try again when you are connected.';
  return 'Something went wrong. Try again.';
}

/** The mask to put on once a purchase of `itemId` lands (a pack: its first mask). */
export function maskToWear(itemId: string): string | null {
  const item = catalogItem(itemId);
  if (item === undefined) return null;
  const first = grantsOf(item)[0];
  return first !== undefined && catalogItem(first)?.kind === 'mask' ? first : null;
}

/** Did the purchase of `itemId` arrive in this profile? */
export function purchaseLanded(me: MeResponse | null, itemId: string): boolean {
  const item = catalogItem(itemId);
  if (me === null || item === undefined) return false;
  const owned = ownedSet(me);
  return grantsOf(item).every((id) => owned.has(id));
}

export function enterShop(ctx: AppCtx, s: Extract<Screen, { name: 'shop' }>, id: number): Cleanup {
  const v: ShopView = {
    catalog: null,
    me: ctx.session.me(),
    canBuyWithMoney: ctx.platform.canBuyWithMoney,
    selected: equippedMask(ctx.session.me()),
    busy: null,
    status: '',
    error: false,
    lootBonus: offerLootBonus(ctx),
  };
  let preview: Preview | null = null;
  let disposed = false;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  const live = (): boolean => !disposed && ctx.isCurrent(id);

  const say = (status: string, error = false): void => {
    v.status = status;
    v.error = error;
    render();
  };
  const fail = (err: unknown): void => {
    v.busy = null;
    say(shopError(asApiError(err).code), true);
  };
  const nameOf = (itemId: string): string => catalogItem(itemId)?.name ?? itemId;
  const adopt = (me: MeResponse): void => {
    v.me = me;
    ctx.session.set(me);
  };

  function render(): void {
    if (!live()) return;
    renderShop(ctx.dom.screen, shopModel(v), preview?.canvas ?? null, {
      select(itemId) {
        ctx.telemetry.analytics.track('item_view', { item_id: itemId });
        v.selected = itemId;
        preview?.setMask(itemId);
        render();
      },
      act,
      lootBonus,
      back: () => ctx.dispatch({ type: 'back' }),
    });
  }

  async function wear(itemId: string): Promise<void> {
    adopt(await ctx.api.equip(itemId));
    v.selected = itemId;
    preview?.setMask(itemId);
  }

  function act(itemId: string, action: CardAction): void {
    if (v.busy !== null) return;
    if (action.kind === 'signIn') return ctx.dispatch({ type: 'signIn' });
    if (action.kind === 'none') return;
    v.busy = itemId;
    if (action.kind === 'equip') {
      say('Putting it on…');
      wear(itemId).then(() => {
        ctx.telemetry.analytics.track('equip', { item_id: itemId });
        v.busy = null;
        say(`Wearing ${nameOf(itemId)}.`);
      }, fail);
    } else if (action.kind === 'loot') {
      say('Buying…');
      ctx.api
        .buyWithLoot(itemId)
        .then(adopt)
        .then(() => wear(itemId))
        .then(() => {
          ctx.telemetry.analytics.track('loot_spend', { item_id: itemId, cost: action.cost });
          v.busy = null;
          say(`${nameOf(itemId)} is yours. Wearing it now.`);
        }, fail);
    } else {
      say('Opening checkout…');
      ctx.telemetry.analytics.track('checkout_start', {
        item_id: itemId,
        amount_cents: action.cents,
      });
      ctx.telemetry.analytics.flush(); // the page is about to leave for Stripe
      void ctx.platform.buy(itemId).then((outcome) => {
        if (outcome === 'ok') return; // on the way to Stripe
        v.busy = null;
        say(outcome === 'cancelled' ? 'Checkout cancelled.' : 'Could not open checkout.', true);
      });
    }
  }

  function lootBonus(): void {
    if (v.lootBonus !== 'offer') return;
    watchLootBonus(ctx, (b) => {
      v.lootBonus = b;
      if (b === 'claimed' || b === 'limit') v.me = ctx.session.me();
      render();
    });
  }

  /** Back from Stripe: wait for the webhook's grant to show up on /me, then wear it. */
  function awaitPurchase(c: CheckoutReturn, triesLeft: number): void {
    if (!live()) return;
    if (purchaseLanded(v.me, c.itemId)) {
      const mask = maskToWear(c.itemId);
      const done = (): void => say(`Thanks! ${nameOf(c.itemId)} is yours.`);
      if (mask === null) return done();
      wear(mask).then(done, fail);
      return;
    }
    if (triesLeft <= 0) {
      say('Payment received? It can take a minute to arrive. Check back soon.', true);
      return;
    }
    pollTimer = setTimeout(() => {
      void ctx.session.refresh().then((me) => {
        if (me !== null) v.me = me;
        awaitPurchase(c, triesLeft - 1);
      });
    }, POLL_MS);
  }

  render();
  // The session first: on a first visit it creates the guest the catalog request needs.
  void ctx.session
    .refresh()
    .then(async (me) => [me, await ctx.api.catalog().catch(() => null)] as const)
    .then(([me, catalog]) => {
      if (!live()) return;
      v.me = me;
      v.catalog = catalog ?? offlineCatalog();
      if (v.selected === equippedMask(null)) v.selected = equippedMask(me);
      preview?.setMask(v.selected);
      if (me === null) v.lootBonus = 'none'; // the claim needs the server
      if (catalog === null) say('Offline: you can look, but not buy.', true);
      else if (s.checkout?.status === 'cancel') say('Checkout cancelled. Nothing was charged.');
      else if (s.checkout?.status === 'success') {
        say('Payment done. Waiting for it to arrive…');
        awaitPurchase(s.checkout, POLL_TRIES);
      } else render();
    });
  void ctx.assets(ctx.lastWeek()?.building.id ?? 'building-001').then((assets) => {
    if (!live()) return;
    try {
      preview = createPreview(assets, v.selected);
    } catch (err) {
      console.warn('no preview (WebGL unavailable):', err);
    }
    render();
  });

  return () => {
    disposed = true;
    if (pollTimer !== null) clearTimeout(pollTimer);
    preview?.dispose();
    preview = null;
  };
}
