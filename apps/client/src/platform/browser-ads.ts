// The ad director wired to the browser: real timers, and the banner containers in index.html
// (outside #screen, so screen re-renders never drop a banner). ads.ts itself has no DOM.
import { createAds, type AdEvent, type Ads, type BannerSlots } from './ads';
import type { Platform } from './index';

function domBannerSlots(): BannerSlots {
  return {
    setVisible(slotId, visible) {
      const el = document.getElementById(slotId);
      if (el !== null) el.hidden = !visible;
      document.body.classList.toggle('has-banner', visible);
    },
  };
}

export function createBrowserAds(platform: Platform, onAd?: (e: AdEvent) => void): Ads {
  return createAds({
    platform,
    ...(onAd === undefined ? {} : { onAd }),
    slots: domBannerSlots(),
    now: Date.now,
    setTimeout: (cb, ms) => window.setTimeout(cb, ms),
    clearTimeout: (t) => typeof t === 'number' && window.clearTimeout(t),
  });
}
