// Ad placements and the rules that keep them fair (docs/spec-money.md, "Ad placements" and rules
// 1–4), as pure functions of the screens. ads.ts applies them; the screens never decide.
//
//   after_dry_run  midgame   leaving a dry run's results (Run again, or back to Week)
//   scout_cam      rewarded  entry select before a dry run
//   loot_bonus     rewarded  week screen (and the shop, T19)
//   menu_banner    banner    week screen (and the shop side panel, T19)
//
// A "scene" is one visit to a screen. No scene ever has both a midgame and a rewarded offer: a
// visit that began with a midgame offers no rewarded buttons, and a visit that offered one is
// never left with a midgame.
import type { Screen } from '../app/state';

export type Placement = 'after_dry_run' | 'scout_cam' | 'loot_bonus' | 'menu_banner';
export type RewardedPlacement = 'scout_cam' | 'loot_bonus';
export type AdKind = 'midgame' | 'rewarded' | 'banner';
export type ScreenName = Screen['name'];

export const PLACEMENTS = {
  // Screens the midgame plays on the way out of.
  after_dry_run: { kind: 'midgame', screens: ['results', 'debrief'] },
  scout_cam: { kind: 'rewarded', screens: ['entry'] },
  loot_bonus: { kind: 'rewarded', screens: ['week'] },
  menu_banner: { kind: 'banner', screens: ['week'] },
} as const satisfies Record<Placement, { kind: AdKind; screens: readonly ScreenName[] }>;

/**
 * Screens no ad of any kind may touch: the runs, the walk-in, every ranked screen ("the shot is
 * sacred"), and the sign-in gate on the way to the walk-in.
 */
export const NO_AD_SCREENS: readonly ScreenName[] = [
  'boot',
  'run',
  'ranked',
  'walkIn',
  'resume',
  'rankedResults',
  'rankedDebrief',
  'signIn',
];

/** The banner container (index.html) and its CrazyGames size (728×90 leaderboard). */
export const MENU_BANNER_SLOT = 'menu-banner';
export const BANNER_SLOTS: Readonly<Record<string, { width: number; height: number }>> = {
  [MENU_BANNER_SLOT]: { width: 728, height: 90 },
};
/** CrazyGames refuses a banner refresh in the same container sooner than this. */
export const BANNER_COOLDOWN_MS = 20_000;

/** The ads one scene (screen visit) has had. */
export type SceneAds = { midgame: boolean; rewarded: boolean };
export const NO_ADS: SceneAds = { midgame: false, rewarded: false };

export function adFree(s: Screen): boolean {
  return NO_AD_SCREENS.includes(s.name);
}

/** A dry run's results or debrief: never the rookie job's, never a ranked screen. */
export function isDryResults(s: Screen): boolean {
  return (s.name === 'results' || s.name === 'debrief') && s.result.mode === 'dry';
}

/** Placement p belongs on screen s at all. */
export function placementOn(p: Placement, s: Screen): boolean {
  if (adFree(s)) return false;
  const screens: readonly ScreenName[] = PLACEMENTS[p].screens;
  return screens.includes(s.name);
}

/** Rewarded placement p may be offered on s in a scene that has had `scene`. */
export function canOfferRewarded(p: RewardedPlacement, s: Screen, scene: SceneAds): boolean {
  return placementOn(p, s) && !scene.midgame;
}

/** The menu banner shows on s. */
export function bannerOn(s: Screen): boolean {
  return placementOn('menu_banner', s);
}

/**
 * Play the after_dry_run midgame while going from `from` to `to`? Only when leaving a dry run's
 * results scene (results ↔ debrief stays inside it) for another dry run or the week screen, and
 * only if that scene offered no rewarded button.
 */
export function midgameOnLeave(from: Screen, to: Screen, fromScene: SceneAds): boolean {
  if (!isDryResults(from) || isDryResults(to) || fromScene.rewarded) return false;
  if (to.name === 'run') return to.mode === 'dry';
  return to.name === 'week';
}
