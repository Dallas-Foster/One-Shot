// The CrazyGames build (docs/spec-money.md): wraps the HTML5 SDK v3's ad, banner, game and user
// modules. The SDK script is added to index.html by the crazygames Vite mode; every call waits for
// SDK.init(). If the script is blocked or init fails, the game still runs: no ads, no portal
// sign-in (CrazyGames forbids penalising adblock users). Ad start and end are tracked from the
// SDK's own callbacks, so audio mute and sim pause follow the ad that is really on screen.
import { BANNER_SLOTS } from './placements';
import type { Platform, PlatformDeps } from './index';
import { isCgError, type CgSdk, type CgWindow } from './sdk-types';

export type CrazyGamesOptions = Pick<PlatformDeps, 'crazyGamesSession'> & {
  /** Where the SDK comes from (tests pass a fake); default window.CrazyGames.SDK. */
  sdk?: () => CgSdk | undefined;
  initTimeoutMs?: number;
  /** Give up on an ad that has not started by then (the game must not stay blocked). */
  adStartTimeoutMs?: number;
  setTimeout?: (cb: () => void, ms: number) => unknown;
};

export const INIT_TIMEOUT_MS = 8_000;
export const AD_START_TIMEOUT_MS = 12_000;

const fromWindow = (): CgSdk | undefined =>
  typeof window === 'undefined' ? undefined : (window as CgWindow).CrazyGames?.SDK;

const describe = (err: unknown): string =>
  isCgError(err)
    ? `${err.code}${err.message === undefined ? '' : `: ${err.message}`}`
    : String(err);

export function createCrazyGamesPlatform(o: CrazyGamesOptions): Platform {
  const later = o.setTimeout ?? ((cb: () => void, ms: number) => setTimeout(cb, ms));
  const startCbs: (() => void)[] = [];
  const endCbs: (() => void)[] = [];
  let playing = false;
  let ready: Promise<CgSdk | null> | null = null;

  async function initSdk(): Promise<CgSdk | null> {
    const sdk = (o.sdk ?? fromWindow)();
    if (sdk === undefined) {
      console.warn('CrazyGames SDK not loaded: playing without ads or portal sign-in');
      return null;
    }
    try {
      await new Promise<void>((resolve, reject) => {
        later(() => reject(new Error('SDK.init timed out')), o.initTimeoutMs ?? INIT_TIMEOUT_MS);
        sdk.init().then(resolve, reject);
      });
    } catch (err) {
      console.warn('CrazyGames SDK init failed:', describe(err));
      return null;
    }
    return sdk.environment === 'disabled' ? null : sdk;
  }
  const sdkReady = (): Promise<CgSdk | null> => (ready ??= initSdk());

  /** Fire-and-forget SDK calls; a throwing SDK must never break the game. */
  const withSdk = (fn: (sdk: CgSdk) => unknown): void => {
    void sdkReady().then((sdk) => {
      if (sdk === null) return;
      try {
        const r = fn(sdk);
        if (r instanceof Promise) r.catch((err: unknown) => console.warn(describe(err)));
      } catch (err) {
        console.warn('CrazyGames SDK call failed:', describe(err));
      }
    });
  };

  const adStarted = (): void => {
    if (playing) return;
    playing = true;
    startCbs.forEach((cb) => cb());
  };
  const adOver = (): void => {
    if (!playing) return;
    playing = false;
    endCbs.forEach((cb) => cb());
  };

  /** True only when the ad ran to adFinished. */
  async function showAd(kind: 'midgame' | 'rewarded'): Promise<boolean> {
    const sdk = await sdkReady();
    if (sdk === null) return false;
    return new Promise((resolve) => {
      let settled = false;
      let started = false;
      const settle = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };
      later(() => {
        if (!started) settle(false);
      }, o.adStartTimeoutMs ?? AD_START_TIMEOUT_MS);
      try {
        sdk.ad.requestAd(kind, {
          adStarted() {
            started = true;
            adStarted();
          },
          adFinished() {
            adOver();
            settle(true);
          },
          adError(err) {
            adOver();
            settle(false);
            if (err.code !== 'adCooldown' && err.code !== 'unfilled') {
              console.warn(`${kind} ad:`, describe(err));
            }
          },
        });
      } catch (err) {
        console.warn(`${kind} ad request failed:`, describe(err));
        adOver();
        settle(false);
      }
    });
  }

  return {
    name: 'crazygames',
    hasAds: true,
    init: () => sdkReady().then(() => undefined),
    loadingStart: () => withSdk((s) => s.game.loadingStart()),
    loadingStop: () => withSdk((s) => s.game.loadingStop()),
    gameplayStart: () => withSdk((s) => s.game.gameplayStart()),
    gameplayStop: () => withSdk((s) => s.game.gameplayStop()),
    showMidgameAd: () => showAd('midgame').then(() => undefined),
    showRewardedAd: () => showAd('rewarded'),
    showBanner(slotId) {
      const size = BANNER_SLOTS[slotId];
      if (size === undefined) return;
      withSdk((s) => s.banner.requestBanner({ id: slotId, ...size }));
    },
    hideBanner: (slotId) => withSdk((s) => s.banner.clearBanner(slotId)),

    /** Resolves null when cancelled or unavailable; a failed server exchange rejects. */
    async signIn(opts) {
      const sdk = await sdkReady();
      if (sdk === null || !sdk.user.isUserAccountAvailable) return null;
      let user = await sdk.user.getUser().catch(() => null);
      if (user === null) {
        if (opts?.prompt === false) return null;
        try {
          user = await sdk.user.showAuthPrompt();
        } catch (err) {
          if (!isCgError(err) || err.code !== 'userAlreadySignedIn') return null;
        }
      }
      const token = await sdk.user.getUserToken();
      return o.crazyGamesSession(token);
    },

    // Until CrazyGames enables in-game purchases for the game.
    canBuyWithMoney: false,
    buy: () => Promise.resolve('error'),
    onAdStart: (cb) => void startCbs.push(cb),
    onAdEnd: (cb) => void endCbs.push(cb),
  };
}
