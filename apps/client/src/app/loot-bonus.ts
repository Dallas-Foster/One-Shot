// The +100 Loot rewarded ad (loot_bonus, docs/spec-money.md) on the week screen and in the shop:
// the ad director plays it, and only a completed ad is claimed with POST /rewards/claim, which
// enforces the 3-a-day cap. The new balance goes into the session.
import type { LootBonus } from '../ui/screens/shop';
import { asApiError } from './api';
import type { AppCtx } from './context';

/** The first state for this visit. Asking the director counts as offering, so ask once. */
export function offerLootBonus(ctx: AppCtx): LootBonus {
  if (ctx.session.me() === null) return 'none'; // the claim needs the server
  return ctx.ads.offer('loot_bonus') ? 'offer' : 'none';
}

/** Watch the ad and claim the reward; `set` hears every state change. */
export function watchLootBonus(ctx: AppCtx, set: (b: LootBonus) => void): void {
  set('watching');
  void ctx.ads.watch('loot_bonus').then(async (done) => {
    if (!done) return set('failed');
    try {
      const r = await ctx.api.claimReward();
      const me = ctx.session.me();
      if (me !== null) ctx.session.set({ ...me, loot: r.loot });
      set(r.remaining > 0 ? 'claimed' : 'limit');
    } catch (err) {
      set(asApiError(err).code === 'reward_limit' ? 'limit' : 'failed');
    }
  });
}
