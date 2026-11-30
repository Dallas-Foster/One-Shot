// All money code sits behind one Platform (docs/spec-money.md, "Platform interface"), so the game
// never knows which build it is in. The build is the Vite mode: `site` (default) or `crazygames`
// (only that one loads the CrazyGames SDK script; see vite.config.ts).
// Which ad may appear where is decided by placements.ts and ads.ts, never by the screens.
import { createCrazyGamesPlatform } from './crazygames';
import { createSitePlatform } from './site';

export type PlatformName = 'site' | 'crazygames';

export type BuyOutcome = 'ok' | 'cancelled' | 'error';

export interface Platform {
  name: PlatformName;
  /** False on the site build: rewarded buttons and banner slots are not shown at all. */
  hasAds: boolean;
  init(): Promise<void>;
  loadingStart(): void;
  loadingStop(): void;
  /** Call around every run (and the pause menu). */
  gameplayStart(): void;
  gameplayStop(): void;
  /** Resolves after the ad, or at once if there is none (no fill, cooldown, adblock). */
  showMidgameAd(): Promise<void>;
  /** True only if the ad completed. */
  showRewardedAd(): Promise<boolean>;
  showBanner(slotId: string): void;
  hideBanner(slotId: string): void;
  /**
   * A server session token, or null (cancelled, unavailable, or a build whose sign-in is the
   * email form on the gate screen). prompt: false signs in only if the player already is.
   */
  signIn(opts?: { prompt?: boolean }): Promise<string | null>;
  canBuyWithMoney: boolean;
  buy(itemId: string): Promise<BuyOutcome>;
  /** Mute audio and pause the sim between these two. */
  onAdStart(cb: () => void): void;
  onAdEnd(cb: () => void): void;
}

/**
 * What a platform needs from the app: trading a portal token for a server session, and a Stripe
 * Checkout URL for an item (POST /shop/checkout) and a way to go there.
 */
export type PlatformDeps = {
  crazyGamesSession(token: string): Promise<string>;
  checkoutUrl(itemId: string): Promise<string>;
  redirect(url: string): void;
};

export function platformName(mode: string): PlatformName {
  return mode === 'crazygames' ? 'crazygames' : 'site';
}

/** The platform for this build (both wrappers are small; only the SDK script differs per build). */
export function createPlatform(name: PlatformName, deps: PlatformDeps): Platform {
  return name === 'crazygames' ? createCrazyGamesPlatform(deps) : createSitePlatform(deps);
}
