// A fake Platform for the ad rule tests: records every call, and plays ads that fire the
// platform's ad start/end callbacks and resolve when the test says so.
import type { Platform } from '../src/platform/index';
import type { BannerSlots } from '../src/platform/ads';

export type FakePlatform = Platform & {
  calls: string[];
  /** Finish the ad that is up: completed (true) or skipped/failed (false). */
  finishAd(completed: boolean): void;
  adUp(): boolean;
};

export function fakePlatform(hasAds = true): FakePlatform {
  const calls: string[] = [];
  const starts: (() => void)[] = [];
  const ends: (() => void)[] = [];
  let pending: ((completed: boolean) => void) | null = null;

  const play = (kind: string): Promise<boolean> => {
    calls.push(kind);
    starts.forEach((cb) => cb());
    return new Promise((resolve) => {
      pending = (completed) => {
        pending = null;
        ends.forEach((cb) => cb());
        resolve(completed);
      };
    });
  };

  return {
    name: hasAds ? 'crazygames' : 'site',
    hasAds,
    calls,
    init: () => Promise.resolve(),
    loadingStart: () => void calls.push('loadingStart'),
    loadingStop: () => void calls.push('loadingStop'),
    gameplayStart: () => void calls.push('gameplayStart'),
    gameplayStop: () => void calls.push('gameplayStop'),
    showMidgameAd: () => play('midgame').then(() => undefined),
    showRewardedAd: () => play('rewarded'),
    showBanner: (id) => void calls.push(`showBanner ${id}`),
    hideBanner: (id) => void calls.push(`hideBanner ${id}`),
    signIn: () => Promise.resolve(null),
    canBuyWithMoney: false,
    buy: () => Promise.resolve('error'),
    onAdStart: (cb) => void starts.push(cb),
    onAdEnd: (cb) => void ends.push(cb),
    finishAd(completed) {
      if (pending === null) throw new Error('no ad is up');
      pending(completed);
    },
    adUp: () => pending !== null,
  };
}

/** Banner containers as a map of slot → visible. */
export function fakeSlots(): BannerSlots & { visible: Map<string, boolean> } {
  const visible = new Map<string, boolean>();
  return { visible, setVisible: (id, v) => void visible.set(id, v) };
}

/** A manual clock with setTimeout/clearTimeout. */
export function fakeClock(start = 1_000_000) {
  let now = start;
  let next = 1;
  const timers = new Map<number, { at: number; cb: () => void }>();
  return {
    now: () => now,
    setTimeout(cb: () => void, ms: number): unknown {
      const id = next++;
      timers.set(id, { at: now + ms, cb });
      return id;
    },
    clearTimeout(id: unknown): void {
      if (typeof id === 'number') timers.delete(id);
    },
    advance(ms: number): void {
      now += ms;
      for (const [id, t] of [...timers]) {
        if (t.at <= now) {
          timers.delete(id);
          t.cb();
        }
      }
    },
    pending: () => timers.size,
  };
}
