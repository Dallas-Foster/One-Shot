// T18: the CrazyGames SDK wrapper (platform/crazygames.ts) against a fake SDK: ad callbacks,
// rewarded only on adFinished, a missing or failing SDK, banners and sign-in.
import { describe, expect, it, vi } from 'vitest';
import { createCrazyGamesPlatform } from '../src/platform/crazygames';
import { createSitePlatform } from '../src/platform/site';
import { platformName } from '../src/platform/index';
import type { CgAdCallbacks, CgSdk, CgUser } from '../src/platform/sdk-types';

type AdScript = (cb: CgAdCallbacks) => void;

function fakeSdk(
  o: { init?: () => Promise<void>; user?: CgUser | null; prompt?: () => Promise<CgUser> } = {},
) {
  const calls: string[] = [];
  let ad: AdScript = (cb) => {
    cb.adStarted?.();
    cb.adFinished?.();
  };
  const sdk: CgSdk = {
    init: o.init ?? (() => Promise.resolve()),
    environment: 'local',
    ad: {
      requestAd(kind, cb) {
        calls.push(`requestAd ${kind}`);
        ad(cb);
      },
    },
    banner: {
      requestBanner(b) {
        calls.push(`requestBanner ${b.id} ${b.width}x${b.height}`);
        return Promise.resolve();
      },
      clearBanner: (id) => void calls.push(`clearBanner ${id}`),
    },
    game: {
      loadingStart: () => void calls.push('loadingStart'),
      loadingStop: () => void calls.push('loadingStop'),
      gameplayStart: () => void calls.push('gameplayStart'),
      gameplayStop: () => void calls.push('gameplayStop'),
    },
    user: {
      isUserAccountAvailable: true,
      getUser: () => Promise.resolve(o.user ?? null),
      showAuthPrompt: o.prompt ?? (() => Promise.resolve({ username: 'NightOwl77' })),
      getUserToken: () => Promise.resolve('cg-jwt'),
    },
  };
  return { sdk, calls, setAd: (f: AdScript) => (ad = f) };
}

function platformWith(f: ReturnType<typeof fakeSdk> | null, exchanged: string[] = []) {
  const timers: (() => void)[] = [];
  const p = createCrazyGamesPlatform({
    sdk: () => f?.sdk,
    crazyGamesSession: (t) => {
      exchanged.push(t);
      return Promise.resolve(`session-for-${t}`);
    },
    setTimeout: (cb) => timers.push(cb),
  });
  const events: string[] = [];
  p.onAdStart(() => events.push('start'));
  p.onAdEnd(() => events.push('end'));
  return { p, events, fireTimers: () => timers.splice(0).forEach((cb) => cb()) };
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe('builds', () => {
  it('the Vite mode picks the platform', () => {
    expect(platformName('crazygames')).toBe('crazygames');
    expect(platformName('production')).toBe('site');
    expect(platformName('development')).toBe('site');
  });

  const siteDeps = (go: string[] = [], fail = false) => ({
    checkoutUrl: (itemId: string) =>
      fail ? Promise.reject(new Error('503')) : Promise.resolve(`https://pay.test/${itemId}`),
    redirect: (url: string) => void go.push(url),
  });

  it('the site build buys through Stripe Checkout: it goes to the session page', async () => {
    const go: string[] = [];
    const site = createSitePlatform(siteDeps(go));
    expect(site.canBuyWithMoney).toBe(true);
    expect(await site.buy('tiger')).toBe('ok');
    expect(go).toEqual(['https://pay.test/tiger']);
    const broken = createSitePlatform(siteDeps(go, true));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await broken.buy('tiger')).toBe('error');
    expect(go).toHaveLength(1);
  });

  it('the site build has no ads: midgame resolves at once, rewarded never pays', async () => {
    const site = createSitePlatform(siteDeps());
    expect(site.hasAds).toBe(false);
    await site.showMidgameAd();
    expect(await site.showRewardedAd()).toBe(false);
  });
});

describe('video ads', () => {
  it('rewarded is true only on adFinished, with start/end around it', async () => {
    const f = fakeSdk();
    const t = platformWith(f);
    expect(await t.p.showRewardedAd()).toBe(true);
    expect(f.calls).toContain('requestAd rewarded');
    expect(t.events).toEqual(['start', 'end']);
  });

  it('rewarded is false on adError, and the game goes on', async () => {
    const f = fakeSdk();
    f.setAd((cb) => {
      cb.adStarted?.();
      cb.adError?.({ code: 'other', message: 'closed' });
    });
    const t = platformWith(f);
    expect(await t.p.showRewardedAd()).toBe(false);
    expect(t.events).toEqual(['start', 'end']);
  });

  it('an unfilled or cooled-down midgame resolves without start/end', async () => {
    const f = fakeSdk();
    f.setAd((cb) => cb.adError?.({ code: 'adCooldown' }));
    const t = platformWith(f);
    await t.p.showMidgameAd();
    expect(f.calls).toContain('requestAd midgame');
    expect(t.events).toEqual([]);
  });

  it('an ad that never starts stops blocking the game after the timeout', async () => {
    const f = fakeSdk();
    f.setAd(() => {}); // the SDK never calls back
    const t = platformWith(f);
    const ad = t.p.showRewardedAd();
    await flush();
    t.fireTimers();
    expect(await ad).toBe(false);
  });

  it('a missing SDK (adblock) means no ads, not a broken game', async () => {
    const t = platformWith(null);
    await t.p.init();
    await t.p.showMidgameAd();
    expect(await t.p.showRewardedAd()).toBe(false);
    expect(await t.p.signIn()).toBeNull();
  });

  it('a failing SDK.init means no ads', async () => {
    const f = fakeSdk({ init: () => Promise.reject(new Error('boom')) });
    const t = platformWith(f);
    expect(await t.p.showRewardedAd()).toBe(false);
    expect(f.calls).not.toContain('requestAd rewarded');
  });
});

describe('game events and banners', () => {
  it('forwards loading and gameplay events once init is done', async () => {
    const f = fakeSdk();
    const t = platformWith(f);
    t.p.loadingStart();
    t.p.loadingStop();
    t.p.gameplayStart();
    t.p.gameplayStop();
    await flush();
    expect(f.calls).toEqual(['loadingStart', 'loadingStop', 'gameplayStart', 'gameplayStop']);
  });

  it('requests the menu banner at its 728×90 size and clears it', async () => {
    const f = fakeSdk();
    const t = platformWith(f);
    t.p.showBanner('menu-banner');
    t.p.showBanner('no-such-slot');
    t.p.hideBanner('menu-banner');
    await flush();
    expect(f.calls).toEqual(['requestBanner menu-banner 728x90', 'clearBanner menu-banner']);
  });
});

describe('sign-in', () => {
  it('prompts, then trades the user token for a server session', async () => {
    const exchanged: string[] = [];
    const t = platformWith(fakeSdk(), exchanged);
    expect(await t.p.signIn()).toBe('session-for-cg-jwt');
    expect(exchanged).toEqual(['cg-jwt']);
  });

  it('without a prompt, signs in only a player already signed in to the portal', async () => {
    expect(await platformWith(fakeSdk()).p.signIn({ prompt: false })).toBeNull();
    const known = platformWith(fakeSdk({ user: { username: 'NightOwl77' } }));
    expect(await known.p.signIn({ prompt: false })).toBe('session-for-cg-jwt');
  });

  it('a cancelled prompt resolves null', async () => {
    const f = fakeSdk({ prompt: () => Promise.reject({ code: 'userCancelled' }) });
    expect(await platformWith(f).p.signIn()).toBeNull();
  });
});
