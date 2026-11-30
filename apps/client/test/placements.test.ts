// T18: the ad placement rules (docs/spec-money.md, "Ad placements" and rules 1–4) as pure
// functions of the screens.
import { describe, expect, it } from 'vitest';
import type { Screen } from '../src/app/state';
import {
  NO_ADS,
  NO_AD_SCREENS,
  PLACEMENTS,
  bannerOn,
  canOfferRewarded,
  isDryResults,
  midgameOnLeave,
  placementOn,
  type Placement,
} from '../src/platform/placements';
import { S } from './ad-screens';

const ALL: Screen[] = Object.values(S);
const PLACEMENT_NAMES = Object.keys(PLACEMENTS) as Placement[];

describe('no ads where the shot is sacred', () => {
  it('lists runs, walk-in and every ranked screen as ad-free', () => {
    for (const name of ['run', 'ranked', 'walkIn', 'resume', 'rankedResults', 'rankedDebrief']) {
      expect(NO_AD_SCREENS).toContain(name);
    }
  });

  it('allows no placement at all on an ad-free screen', () => {
    for (const s of ALL.filter((x) => NO_AD_SCREENS.includes(x.name))) {
      for (const p of PLACEMENT_NAMES) expect(placementOn(p, s), `${p} on ${s.name}`).toBe(false);
    }
  });

  it('never plays a midgame into or out of a run, walk-in or ranked screen', () => {
    for (const from of ALL) {
      for (const to of ALL) {
        if (!midgameOnLeave(from, to, NO_ADS)) continue;
        expect(NO_AD_SCREENS.includes(from.name)).toBe(false);
        expect(['week', 'run']).toContain(to.name);
      }
    }
  });
});

describe('after_dry_run midgame', () => {
  it('plays when leaving dry results for another dry run or the week', () => {
    expect(midgameOnLeave(S.dryResults, S.dryRun, NO_ADS)).toBe(true);
    expect(midgameOnLeave(S.dryResults, S.week, NO_ADS)).toBe(true);
    expect(midgameOnLeave(S.dryDebrief, S.week, NO_ADS)).toBe(true);
  });

  it('does not play moving between results and debrief (same scene)', () => {
    expect(midgameOnLeave(S.dryResults, S.dryDebrief, NO_ADS)).toBe(false);
    expect(midgameOnLeave(S.dryDebrief, S.dryResults, NO_ADS)).toBe(false);
  });

  it('never plays after the rookie job or any ranked screen', () => {
    expect(isDryResults(S.rookieResults)).toBe(false);
    expect(midgameOnLeave(S.rookieResults, S.week, NO_ADS)).toBe(false);
    expect(midgameOnLeave(S.rookieResults, S.rookieRun, NO_ADS)).toBe(false);
    expect(midgameOnLeave(S.rankedResults, S.week, NO_ADS)).toBe(false);
    expect(midgameOnLeave(S.rankedDebrief, S.week, NO_ADS)).toBe(false);
    expect(midgameOnLeave(S.rankedResults, S.rankedDebrief, NO_ADS)).toBe(false);
  });

  it('plays only from dry results, from nowhere else', () => {
    for (const from of ALL.filter((s) => !isDryResults(s))) {
      for (const to of ALL) expect(midgameOnLeave(from, to, NO_ADS)).toBe(false);
    }
  });
});

describe('rewarded and midgame never share a scene', () => {
  it('a scene that offered a rewarded button is never left with a midgame', () => {
    expect(midgameOnLeave(S.dryResults, S.week, { midgame: false, rewarded: true })).toBe(false);
  });

  it('a scene that began with a midgame offers no rewarded button', () => {
    const afterMidgame = { midgame: true, rewarded: false };
    expect(canOfferRewarded('loot_bonus', S.week, afterMidgame)).toBe(false);
    expect(canOfferRewarded('loot_bonus', S.week, NO_ADS)).toBe(true);
  });

  it('no screen with a rewarded placement is a midgame trigger', () => {
    const rewardedScreens = new Set<string>([
      ...PLACEMENTS.scout_cam.screens,
      ...PLACEMENTS.loot_bonus.screens,
    ]);
    for (const name of PLACEMENTS.after_dry_run.screens)
      expect(rewardedScreens.has(name)).toBe(false);
  });
});

describe('rewarded placements', () => {
  it('Scout Cam is offered only on entry select (dry runs)', () => {
    for (const s of ALL) {
      expect(canOfferRewarded('scout_cam', s, NO_ADS), s.name).toBe(s.name === 'entry');
    }
  });

  it('+100 Loot is offered only on the week screen and in the shop', () => {
    for (const s of ALL) {
      expect(canOfferRewarded('loot_bonus', s, NO_ADS), s.name).toBe(
        s.name === 'week' || s.name === 'shop',
      );
    }
  });
});

describe('menu banner', () => {
  it('shows on the week screen and the shop only (never in runs, walk-in or ranked results)', () => {
    for (const s of ALL) expect(bannerOn(s), s.name).toBe(s.name === 'week' || s.name === 'shop');
  });
});
