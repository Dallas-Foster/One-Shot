// The ad director: applies placements.ts to the app's screen changes. The app tells it about
// every screen change (change()) and it answers with the midgame to play first, if any; it shows
// and hides the menu banner, says which rewarded buttons a screen may offer, holds the Scout Cam
// reward, and reports while an ad is up so the sim stays paused, input is ignored and audio is
// muted (onMute, for audio.ts). It also keeps the platform's loading and gameplay events balanced.
// No DOM here: the banner container is reached through BannerSlots.
import type { PracticeMode } from '../game/dry-run';
import type { Screen } from '../app/state';
import type { Platform } from './index';
import {
  BANNER_COOLDOWN_MS,
  MENU_BANNER_SLOT,
  NO_ADS,
  bannerOn,
  canOfferRewarded,
  midgameOnLeave,
  type RewardedPlacement,
  type SceneAds,
} from './placements';

/** Shows or hides a banner container (it must be visible when the banner is requested). */
export type BannerSlots = { setVisible(slotId: string, visible: boolean): void };

export type AdsDeps = {
  platform: Platform;
  slots: BannerSlots;
  now(): number;
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  /** Analytics: each ad request, start, finish, failure and granted reward. */
  onAd?(e: AdEvent): void;
};

export type AdEvent = {
  phase: 'request' | 'start' | 'finish' | 'error' | 'reward';
  type: 'midgame' | 'rewarded';
  placement: string;
  error?: string;
};

export type Ads = ReturnType<typeof createAds>;

export function createAds(d: AdsDeps) {
  const p = d.platform;
  let screen: Screen = { name: 'boot' };
  let scene: SceneAds = NO_ADS;
  let onScreen = false; // an ad is playing (between the platform's ad start and end)
  let requesting = 0; // ad requests in flight (the game stays blocked until they settle)
  let scoutCam = false;
  let loading = 0;
  let gameplay = false;
  const muteCbs = new Set<(muted: boolean) => void>();

  let bannerUp = false;
  let bannerAt = Number.NEGATIVE_INFINITY; // last request time
  let bannerTimer: unknown = null;

  let current: Omit<AdEvent, 'phase'> | null = null; // the ad being requested, for analytics
  p.onAdStart(() => {
    onScreen = true;
    if (current !== null) d.onAd?.({ phase: 'start', ...current });
    muteCbs.forEach((cb) => cb(true));
  });
  p.onAdEnd(() => {
    onScreen = false;
    muteCbs.forEach((cb) => cb(false));
  });

  async function request<T>(ad: Omit<AdEvent, 'phase'>, show: () => Promise<T>): Promise<T> {
    requesting++;
    current = ad;
    d.onAd?.({ phase: 'request', ...ad });
    try {
      const out = await show();
      d.onAd?.({ phase: 'finish', ...ad });
      return out;
    } catch (err) {
      d.onAd?.({ phase: 'error', ...ad, error: err instanceof Error ? err.message : String(err) });
      throw err;
    } finally {
      current = null;
      requesting--;
    }
  }

  function showBanner(): void {
    if (!p.hasAds || bannerUp || bannerTimer !== null) return;
    const wait = bannerAt + BANNER_COOLDOWN_MS - d.now();
    const go = (): void => {
      bannerTimer = null;
      if (!bannerOn(screen) || blocking()) return;
      bannerUp = true;
      bannerAt = d.now();
      d.slots.setVisible(MENU_BANNER_SLOT, true);
      p.showBanner(MENU_BANNER_SLOT);
    };
    if (wait <= 0) go();
    else bannerTimer = d.setTimeout(go, wait);
  }

  function hideBanner(): void {
    if (bannerTimer !== null) d.clearTimeout(bannerTimer);
    bannerTimer = null;
    if (!bannerUp) return;
    bannerUp = false;
    p.hideBanner(MENU_BANNER_SLOT);
    d.slots.setVisible(MENU_BANNER_SLOT, false);
  }

  /** An ad is up or being requested: ignore input and keep the sim paused. */
  function blocking(): boolean {
    return onScreen || requesting > 0;
  }

  return {
    blocking,
    /** Only while an ad is actually on screen (mute audio, pause the sim). */
    playing: (): boolean => onScreen,
    onMute(cb: (muted: boolean) => void): () => void {
      muteCbs.add(cb);
      return () => muteCbs.delete(cb);
    },

    /**
     * The app is leaving `from` for `to`. Returns the midgame to wait for before entering `to`,
     * or null to enter at once. The menu banner never outlives the screen it was on.
     */
    change(from: Screen, to: Screen): Promise<void> | null {
      hideBanner();
      const midgame = p.hasAds && midgameOnLeave(from, to, scene);
      screen = to;
      scene = { midgame, rewarded: false };
      const placement = `${from.name}>${to.name}`;
      return midgame ? request({ type: 'midgame', placement }, () => p.showMidgameAd()) : null;
    },

    /** `to` is drawn: put up its banner, if it has one. */
    entered(s: Screen): void {
      if (s === screen && bannerOn(s)) showBanner();
    },

    /** Should this screen show rewarded placement r's button? Asking counts as offering it. */
    offer(r: RewardedPlacement): boolean {
      const ok = p.hasAds && canOfferRewarded(r, screen, scene);
      if (ok) scene = { ...scene, rewarded: true };
      return ok;
    },

    /** Play rewarded placement r; true only if it completed (then grant the reward). */
    async watch(r: RewardedPlacement): Promise<boolean> {
      if (!p.hasAds || blocking() || !canOfferRewarded(r, screen, scene)) return false;
      scene = { ...scene, rewarded: true };
      const done = await request({ type: 'rewarded', placement: r }, () => p.showRewardedAd());
      if (done) d.onAd?.({ phase: 'reward', type: 'rewarded', placement: r });
      if (done && r === 'scout_cam') scoutCam = true;
      return done;
    },

    /** The Scout Cam reward is waiting for the next dry run. */
    scoutCamReady: (): boolean => scoutCam,
    /** Starting a run: true (and the reward is used) if this dry run gets full camera cones. */
    takeScoutCam(mode: PracticeMode): boolean {
      if (mode !== 'dry' || !scoutCam) return false;
      scoutCam = false;
      return true;
    },

    /** Balanced loading events around every loading panel. */
    loading(on: boolean): void {
      if (on) {
        if (loading++ === 0) p.loadingStart();
      } else if (loading > 0 && --loading === 0) {
        p.loadingStop();
      }
    },

    /** Gameplay events around runs and the pause menu (only on a change). */
    gameplay(on: boolean): void {
      if (on === gameplay) return;
      gameplay = on;
      if (on) p.gameplayStart();
      else p.gameplayStop();
    },
  };
}
