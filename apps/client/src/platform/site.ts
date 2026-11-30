// The site build (docs/spec-money.md): no ads at launch, so every ad call is a no-op and
// hasAds = false hides the rewarded buttons and banner slots. Sign-in is the email magic-link form
// on the gate screen, so signIn() has nothing to do. Stripe checkout comes with T19.
import type { Platform } from './index';

export function createSitePlatform(): Platform {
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
    // T19: POST /shop/checkout, then redirect to Stripe.
    buy: () => Promise.resolve('error'),
    onAdStart() {},
    onAdEnd() {},
  };
}
