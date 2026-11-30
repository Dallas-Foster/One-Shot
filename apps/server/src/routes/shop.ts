// The shop (docs/spec-server.md, docs/spec-money.md): GET /shop/catalog,
// POST /shop/buy-with-loot, POST /shop/checkout (Stripe Checkout, site build) and
// POST /rewards/claim (+100 Loot after a rewarded ad, 3 per UTC day).
import type { FastifyInstance } from 'fastify';
import {
  BuyRequest,
  CATALOG,
  CURRENCY,
  LOOT,
  RewardClaimRequest,
  catalogItem,
  onSale,
  type CatalogItem,
  type CatalogResponse,
  type CheckoutResponse,
  type MeResponse,
  type RewardClaimResponse,
} from '@one-job/shared';
import { requireMember, requireUser } from '../auth/session';
import { loadMe } from '../auth/users';
import type { AppContext } from '../context';
import { HttpError, parseBody } from '../http';
import { buyWithLoot, ownsItem } from '../shop/inventory';
import { claimReward } from '../shop/loot';
import { findCurrentWeek } from '../weeks/store';

export function shopRoutes(app: FastifyInstance, ctx: AppContext): void {
  /** This week's number, for items sold only in the first weeks (the Founder Pack). */
  async function currentWeekNumber(): Promise<number | null> {
    return (await findCurrentWeek(ctx.db, ctx.now()))?.id ?? null;
  }

  function knownItem(id: string): CatalogItem {
    const item = catalogItem(id);
    if (item === undefined) throw new HttpError(404, 'not_found', 'no such item');
    return item;
  }

  app.get('/shop/catalog', async (req): Promise<CatalogResponse> => {
    await requireUser(ctx, req);
    const week = await currentWeekNumber();
    return {
      currency: CURRENCY,
      items: CATALOG.map((i) => ({
        id: i.id,
        kind: i.kind,
        name: i.name,
        tier: i.tier,
        priceCents: i.priceCents,
        lootCost: i.lootCost,
        contents: [...(i.contents ?? [])],
        onSale: (i.priceCents !== null || i.lootCost !== null) && onSale(i, week),
      })),
    };
  });

  app.post('/shop/buy-with-loot', async (req): Promise<MeResponse> => {
    const user = await requireMember(ctx, req);
    const item = knownItem(parseBody(BuyRequest, req.body).itemId);
    await buyWithLoot(ctx.db, user.id, item);
    req.log.info({ userId: user.id, itemId: item.id, cost: item.lootCost }, 'loot spent');
    const me = await loadMe(ctx.db, user.id);
    if (me === null) throw new HttpError(401, 'unauthorized');
    return me;
  });

  app.post('/shop/checkout', async (req): Promise<CheckoutResponse> => {
    const user = await requireMember(ctx, req);
    const item = knownItem(parseBody(BuyRequest, req.body).itemId);
    if (item.priceCents === null || !onSale(item, await currentWeekNumber())) {
      throw new HttpError(409, 'not_for_sale', 'this item is not sold for money right now');
    }
    if (await ownsItem(ctx.db, user.id, item.id)) {
      throw new HttpError(409, 'already_owned', 'you already own this');
    }
    const back = (status: 'success' | 'cancel'): string => {
      const url = new URL(ctx.env.APP_URL);
      url.searchParams.set('shop', status);
      url.searchParams.set('item', item.id);
      // Stripe fills in the session id; it must stay unescaped.
      return status === 'success' ? `${url.href}&session_id={CHECKOUT_SESSION_ID}` : url.href;
    };
    const session = await ctx.stripe.createCheckoutSession({
      itemId: item.id,
      name: `ONE JOB: ${item.name}`,
      amountCents: item.priceCents,
      currency: CURRENCY,
      userId: user.id,
      successUrl: back('success'),
      cancelUrl: back('cancel'),
    });
    req.log.info({ userId: user.id, itemId: item.id, session: session.id }, 'checkout started');
    return { url: session.url };
  });

  app.post('/rewards/claim', async (req): Promise<RewardClaimResponse> => {
    const user = await requireUser(ctx, req);
    parseBody(RewardClaimRequest, req.body);
    const claimed = await ctx.db.transaction((tx) => claimReward(tx, user.id, ctx.now()));
    if (claimed === null) {
      throw new HttpError(
        409,
        'reward_limit',
        `${LOOT.rewardsPerDay} rewards a day; more tomorrow (UTC)`,
      );
    }
    return { granted: LOOT.reward, ...claimed };
  });
}
