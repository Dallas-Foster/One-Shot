// The site build (docs/spec-money.md): no ads at launch, so every ad call is a no-op and
// hasAds = false hides the rewarded buttons and banner slots. Sign-in is the email magic-link form
// on the gate screen, so signIn() has nothing to do. buy() opens Stripe Checkout
// (docs/spec-money.md "Stripe flow"): the server makes the session, the page goes there, and
// Stripe sends the player back to ?shop=success|cancel, where the shop takes over.
import type { Platform, PlatformDeps } from './index';

export function createSitePlatform(deps: Pick<PlatformDeps, 'checkoutUrl' | 'redirect'>): Platform {
  return {
    name: 'site',
    hasAds: false,
    init: () => Promise.resolve(),
    loadingStart() {},
    loadingStop() {},
    gameplayStart() {},
    gameplayStop() {},
    showMidgameAd: () => Promise.resolve(),
    showRewardedAd: () => Promise.resolve(false),
    showBanner() {},
    hideBanner() {},
    signIn: () => Promise.resolve(null),
    canBuyWithMoney: true,
    /** 'ok' means the page is on its way to Stripe; the result arrives with ?shop= on return. */
    async buy(itemId) {
      try {
        deps.redirect(await deps.checkoutUrl(itemId));
        return 'ok';
      } catch (err) {
        console.warn('checkout failed:', err);
        return 'error';
      }
    },
    onAdStart() {},
    onAdEnd() {},
  };
}
