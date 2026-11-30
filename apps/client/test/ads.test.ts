// T18: the ad director (platform/ads.ts) with a fake platform: midgames on the right screen
// changes only, one ad kind per scene, banners only on the week screen (with the SDK's refresh
// cooldown), the Scout Cam reward, and the pause/mute/blocking state while an ad is up.
import { describe, expect, it } from 'vitest';
import type { Screen } from '../src/app/state';
import { createAds } from '../src/platform/ads';
import { BANNER_COOLDOWN_MS, MENU_BANNER_SLOT } from '../src/platform/placements';
import { S } from './ad-screens';
import { fakeClock, fakePlatform, fakeSlots } from './fake-platform';

function setup(hasAds = true) {
  const platform = fakePlatform(hasAds);
  const slots = fakeSlots();
  const clock = fakeClock();
  const ads = createAds({ platform, slots, ...clock });
  let screen: Screen = { name: 'boot' };
  /** What app.ts does on every screen change. */
  const go = (to: Screen): Promise<void> | null => {
    const midgame = ads.change(screen, to);
    screen = to;
    if (midgame === null) ads.entered(to);
    else void midgame.then(() => ads.entered(to));
    return midgame;
  };
  return { platform, slots, clock, ads, go, calls: platform.calls };
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe('midgame ads', () => {
  it('play only when leaving dry results, and the next screen waits for them', async () => {
    const t = setup();
    expect(t.go(S.title)).toBeNull();
    expect(t.go(S.week)).toBeNull();
    expect(t.go(S.entry)).toBeNull();
    expect(t.go(S.dryRun)).toBeNull();
    expect(t.go(S.dryResults)).toBeNull();
    expect(t.go(S.dryDebrief)).toBeNull();
    const ad = t.go(S.week);
    expect(ad).not.toBeNull();
    expect(t.calls.filter((c) => c === 'midgame')).toHaveLength(1);
    let entered = false;
    void ad?.then(() => (entered = true));
    await flush();
    expect(entered).toBe(false);
    t.platform.finishAd(true);
    await flush();
    expect(entered).toBe(true);
  });

  it('never play after the rookie job or around the ranked shot', () => {
    const t = setup();
    for (const s of [S.rookieRun, S.rookieResults, S.week, S.signIn, S.walkIn, S.ranked]) {
      expect(t.go(s)).toBeNull();
    }
    expect(t.go(S.rankedResults)).toBeNull();
    expect(t.go(S.rankedDebrief)).toBeNull();
    expect(t.go(S.week)).toBeNull();
    expect(t.calls).not.toContain('midgame');
  });

  it('are never requested on the site build', () => {
    const t = setup(false);
    t.go(S.dryResults);
    expect(t.go(S.dryRun)).toBeNull();
    expect(t.calls).not.toContain('midgame');
  });

  it('block input and pause the sim while up, and mute audio', async () => {
    const t = setup();
    const muted: boolean[] = [];
    t.ads.onMute((m) => muted.push(m));
    t.go(S.dryResults);
    const ad = t.go(S.dryRun);
    expect(t.ads.blocking()).toBe(true);
    expect(t.ads.playing()).toBe(true);
    expect(muted).toEqual([true]);
    t.platform.finishAd(false); // skipped or failed: the game still goes on
    await ad;
    expect(t.ads.blocking()).toBe(false);
    expect(t.ads.playing()).toBe(false);
    expect(muted).toEqual([true, false]);
  });
});

describe('one ad kind per scene', () => {
  it('a week screen reached through a midgame offers no rewarded button', async () => {
    const t = setup();
    t.go(S.dryResults);
    const ad = t.go(S.week);
    t.platform.finishAd(true);
    await ad;
    expect(t.ads.offer('loot_bonus')).toBe(false);
    expect(await t.ads.watch('loot_bonus')).toBe(false);
    expect(t.calls).not.toContain('rewarded');
  });

  it('the same week screen reached any other way offers it', () => {
    const t = setup();
    t.go(S.title);
    t.go(S.week);
    expect(t.ads.offer('loot_bonus')).toBe(true);
  });

  it('rewarded placements appear only on their own screens', async () => {
    const t = setup();
    t.go(S.week);
    expect(t.ads.offer('scout_cam')).toBe(false);
    expect(await t.ads.watch('scout_cam')).toBe(false);
    t.go(S.entry);
    expect(t.ads.offer('loot_bonus')).toBe(false);
    t.go(S.dryRun);
    expect(t.ads.offer('scout_cam')).toBe(false);
    t.go(S.ranked);
    expect(t.ads.offer('scout_cam')).toBe(false);
    expect(t.ads.offer('loot_bonus')).toBe(false);
    expect(t.calls).not.toContain('rewarded');
  });

  it('the site build offers no rewarded buttons', () => {
    const t = setup(false);
    t.go(S.entry);
    expect(t.ads.offer('scout_cam')).toBe(false);
  });
});

describe('Scout Cam', () => {
  it('is granted only when the ad completes, and lasts one dry run', async () => {
    const t = setup();
    t.go(S.week);
    t.go(S.entry);
    expect(t.ads.offer('scout_cam')).toBe(true);
    const skipped = t.ads.watch('scout_cam');
    t.platform.finishAd(false);
    expect(await skipped).toBe(false);
    expect(t.ads.scoutCamReady()).toBe(false);

    const watched = t.ads.watch('scout_cam');
    expect(t.ads.blocking()).toBe(true);
    t.platform.finishAd(true);
    expect(await watched).toBe(true);
    expect(t.ads.scoutCamReady()).toBe(true);

    // Never spent on the rookie job (and takeScoutCam does not even accept the ranked mode).
    expect(t.ads.takeScoutCam('rookie')).toBe(false);
    expect(t.ads.takeScoutCam('dry')).toBe(true);
    expect(t.ads.takeScoutCam('dry')).toBe(false); // one run only
  });

  it('cannot chain a second ad while one is up', async () => {
    const t = setup();
    t.go(S.entry);
    const first = t.ads.watch('scout_cam');
    expect(await t.ads.watch('scout_cam')).toBe(false);
    t.platform.finishAd(true);
    await first;
    expect(t.calls.filter((c) => c === 'rewarded')).toHaveLength(1);
  });

  it('after a rewarded entry select, leaving for the run plays no midgame', () => {
    const t = setup();
    t.go(S.entry);
    void t.ads.watch('scout_cam');
    t.platform.finishAd(true);
    expect(t.go(S.dryRun)).toBeNull();
  });
});

describe('menu banner', () => {
  it('shows on the week screen and is gone on every other screen', () => {
    const t = setup();
    t.go(S.title);
    expect(t.calls).not.toContain(`showBanner ${MENU_BANNER_SLOT}`);
    t.go(S.week);
    expect(t.calls).toContain(`showBanner ${MENU_BANNER_SLOT}`);
    expect(t.slots.visible.get(MENU_BANNER_SLOT)).toBe(true);
    t.go(S.entry);
    expect(t.calls).toContain(`hideBanner ${MENU_BANNER_SLOT}`);
    expect(t.slots.visible.get(MENU_BANNER_SLOT)).toBe(false);
  });

  it('is hidden before the walk-in, the run and ranked results', () => {
    const t = setup();
    t.go(S.week);
    for (const s of [S.signIn, S.walkIn, S.ranked, S.rankedResults]) {
      t.go(s);
      expect(t.slots.visible.get(MENU_BANNER_SLOT), s.name).toBe(false);
    }
    expect(t.calls.filter((c) => c.startsWith('showBanner'))).toHaveLength(1);
  });

  it('waits out the 20 s refresh cooldown when the week screen comes back quickly', () => {
    const t = setup();
    t.go(S.week);
    t.go(S.settings);
    t.clock.advance(5_000);
    t.go(S.week);
    expect(t.calls.filter((c) => c.startsWith('showBanner'))).toHaveLength(1);
    t.clock.advance(BANNER_COOLDOWN_MS - 5_000);
    expect(t.calls.filter((c) => c.startsWith('showBanner'))).toHaveLength(2);
  });

  it('drops a waiting banner if the player leaves first', () => {
    const t = setup();
    t.go(S.week);
    t.go(S.settings);
    t.go(S.week);
    t.go(S.entry);
    expect(t.clock.pending()).toBe(0);
    t.clock.advance(BANNER_COOLDOWN_MS);
    expect(t.calls.filter((c) => c.startsWith('showBanner'))).toHaveLength(1);
  });

  it('is never requested on the site build', () => {
    const t = setup(false);
    t.go(S.week);
    expect(t.calls.some((c) => c.startsWith('showBanner'))).toBe(false);
  });
});

describe('loading and gameplay events', () => {
  it('stay balanced however they nest', () => {
    const t = setup();
    t.ads.loading(true);
    t.ads.loading(true);
    t.ads.loading(false);
    t.ads.loading(false);
    t.ads.loading(false); // an extra stop is ignored
    expect(t.calls).toEqual(['loadingStart', 'loadingStop']);
  });

  it('report gameplay only on a change', () => {
    const t = setup();
    t.ads.gameplay(true);
    t.ads.gameplay(true);
    t.ads.gameplay(false); // pause menu
    t.ads.gameplay(true); // resume
    t.ads.gameplay(false); // run over
    t.ads.gameplay(false);
    expect(t.calls).toEqual(['gameplayStart', 'gameplayStop', 'gameplayStart', 'gameplayStop']);
  });
});
