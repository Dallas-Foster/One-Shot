// The app shell: owns the current Screen (state.ts), the API client, the session and the platform,
// and performs the side effects of entering and leaving screens (menus.ts, sign-in-flow.ts,
// practice.ts, ranked-flow.ts, ranked-after.ts). All flow decisions live in transition(); every
// screen change also goes through the ad director (platform/ads.ts), which may play the
// after_dry_run midgame before the next screen is entered. It also owns the audio engine: the
// music follows the screen group, and sound mutes while an ad plays or the tab is hidden.
import { startAppAudio } from '../audio/browser-audio';
import { startTelemetry } from '../analytics/browser';
import { adEvent, send, trackLoaded, trackSignedIn, trackTransition } from '../analytics/app-hooks';
import { musicForScreen } from '../audio/music';
import { ROOKIE_BUILDING } from '../game/buildings';
import { createBrowserAds } from '../platform/browser-ads';
import { createPlatform } from '../platform/index';
import { createApi } from './api';
import { afterBoot } from './boot';
import { createContentCache } from './content-cache';
import { atWeekDay } from './calendar';
import {
  DEV_STARTS,
  errorPanel,
  loadingPanel,
  type AppCtx,
  type AppDom,
  type AppOptions,
  type Cleanup,
} from './context';
import {
  enterDebrief,
  enterEntry,
  enterProfile,
  enterResults,
  enterTitle,
  enterWeek,
} from './menus';
import { enterPracticeRun, submitDryRun } from './practice';
import { enterShop } from './shop-flow';
import { enterRankedDebrief, enterRankedResults } from './ranked-after';
import { enterRankedRun, enterResume, enterWalkIn } from './ranked-flow';
import { SESSION_KEY, createSession, type Session } from './session';
import { enterSignIn } from './sign-in-flow';
import { BOOT, transition, type Action, type Screen } from './state';
import {
  isFirstVisit,
  loadSettings,
  markRookieDone,
  practiceBest,
  recordPractice,
  type KeyValueStore,
} from './storage';
import { loadWeekBundle, withDevBuilding, type WeekBundle } from './week-data';

export { DEV_STARTS, type AppDom, type AppOptions, type DevStart } from './context';

export function startApp(dom: AppDom, opts: AppOptions, store: KeyValueStore): void {
  let screen: Screen = BOOT;
  let visit = 0; // bumps on every screen change so late async work can tell it is stale
  let cleanup: Cleanup | null = null;

  let session: Session | null = null;
  const api = createApi({ baseUrl: opts.apiUrl, token: () => session?.token() ?? null });
  session = createSession(api, store);
  const platform = createPlatform(opts.platform, {
    async crazyGamesSession(token) {
      await ctx.session.ready(); // a guest first, so its practice data merges
      return (await api.crazyGames(token)).token;
    },
    checkoutUrl: async (itemId) => (await api.checkout(itemId)).url,
    redirect: (url) => window.location.assign(url),
  });
  void platform.init();
  const telemetry = startTelemetry(store, opts.platform);
  const ads = createBrowserAds(platform, (e) => send(telemetry.analytics, adEvent(e)));
  ads.loading(true); // until the first screen is up
  const audio = startAppAudio(dom.screen, loadSettings(store).volume, ads);

  const { localBuilding, assets } = createContentCache();

  let last: WeekBundle | null = null;
  let loading: Promise<WeekBundle> | null = null;
  const week = (refresh = false): Promise<WeekBundle> => {
    if (loading !== null) return loading;
    if (last !== null && !refresh) return Promise.resolve(last);
    loading = loadWeekBundle({
      api,
      session: ctx.session,
      localBuilding,
      clientNow: Date.now,
    })
      .then((wb) => withDevBuilding(wb, opts.building ?? null, localBuilding))
      .then((wb) => (last = wb))
      .finally(() => {
        loading = null;
      });
    return loading;
  };

  const ctx: AppCtx = {
    dom,
    opts,
    store,
    api,
    session,
    platform,
    ads,
    audio,
    uploadDeps: {
      api,
      now: Date.now,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
    timers: {
      setInterval: (cb, ms) => window.setInterval(cb, ms),
      clearInterval: (id) => window.clearInterval(id),
    },
    dispatch,
    screen: () => screen,
    isCurrent: (id) => id === visit,
    later(id, work, then) {
      loadingPanel(dom.screen);
      ads.loading(true);
      work.then(
        (v) => {
          ads.loading(false);
          if (id === visit) then(v);
        },
        (err: unknown) => {
          ads.loading(false);
          if (id !== visit) return;
          console.error(err);
          errorPanel(dom.screen, err, refresh, () => dispatch({ type: 'back' }));
        },
      );
    },
    now() {
      if (last?.week.online === true) return Date.now() + last.skewMs;
      return opts.day === null ? Date.now() : atWeekDay(Date.now(), opts.day);
    },
    week,
    lastWeek: () => last,
    localBuilding,
    assets,
    maskId: () => ctx.session.me()?.equipped.mask ?? opts.maskId,
    showRun(start) {
      // Called from later(), so only ever on the current visit: leaving stops the run.
      dom.screen.hidden = true;
      dom.screen.replaceChildren();
      dom.stage.hidden = false;
      const stopRun = start();
      ads.gameplay(true);
      const stop = (): void => {
        stopRun();
        ads.gameplay(false);
      };
      cleanup = stop;
      return stop;
    },
    prevBests: new WeakMap(),
    dryRanks: new WeakMap(),
    practice: null,
    ranked: null,
    telemetry,
  };

  function dispatch(a: Action): void {
    if (ads.blocking()) return; // an ad is up: nothing moves until it is over
    if (a.type === 'runEnded' && a.result.mode !== 'ranked') endPractice(a);
    if (a.type === 'quitRun' && screen.name === 'run' && screen.mode === 'rookie') {
      markRookieDone(store);
    }
    const next = transition(screen, a);
    if (next === screen) return;
    leave();
    const from = screen;
    screen = next;
    trackTransition(telemetry.analytics, from, next, a, {
      buildingId: last?.building.id ?? '',
      dryRunsBefore: telemetry.dryRuns(last?.building.id ?? ''),
    });
    const id = ++visit;
    const midgame = ads.change(from, next);
    if (midgame === null) return show(next, id);
    dom.screen.replaceChildren(); // nothing to click while the ad plays
    void midgame.then(() => id === visit && show(next, id));
  }

  function show(s: Screen, id: number): void {
    audio.music(musicForScreen(s.name));
    enter(s, id);
    ads.entered(s);
  }

  function endPractice(a: Extract<Action, { type: 'runEnded' }>): void {
    const r = a.result;
    if (r.mode === 'rookie') markRookieDone(store);
    ctx.prevBests.set(r, practiceBest(store, r.buildingId));
    recordPractice(store, r);
    const p = ctx.practice;
    if (p !== null) {
      submitDryRun(ctx, p.runner, p.week, r, () => {
        if (screen.name === 'results' && screen.result === r) refresh();
      });
    }
  }

  function leave(): void {
    cleanup?.();
    cleanup = null;
    dom.overlay.hidden = true;
  }

  /** Enter the current screen again, as a new visit (Try again, or fresh data to show). */
  function refresh(): void {
    leave();
    visit++;
    enter(screen, visit);
  }

  function enter(s: Screen, id: number): void {
    const keep = (c: Cleanup | void): void => {
      if (c !== undefined) cleanup = c;
    };
    switch (s.name) {
      case 'boot':
        return;
      case 'title':
        return enterTitle(ctx, id);
      case 'week':
        return enterWeek(ctx, id);
      case 'entry':
        return enterEntry(ctx, id);
      case 'run':
        return enterPracticeRun(ctx, s.mode, s.entry, id);
      case 'results':
        return enterResults(ctx, s);
      case 'debrief':
        return enterDebrief(ctx, s);
      case 'settings':
        return enterProfile(ctx, id);
      case 'shop':
        return keep(enterShop(ctx, s, id));
      case 'signIn':
        return enterSignIn(ctx, s, id);
      case 'walkIn':
        return keep(enterWalkIn(ctx, id));
      case 'resume':
        return enterResume(ctx, s.shot);
      case 'ranked':
        return enterRankedRun(ctx, s.shot, id);
      case 'rankedResults':
        return keep(enterRankedResults(ctx, s, id));
      case 'rankedDebrief':
        return enterRankedDebrief(ctx, s, id);
    }
  }

  // Esc goes back on menu screens; during a run the game's own input owns Esc (pause).
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || e.repeat) return;
    if (screen.name === 'run' || screen.name === 'ranked') return;
    dispatch({ type: 'back' });
  });

  // A sign-in link opened in another tab stores the new session: adopt it here too.
  window.addEventListener('storage', (e) => {
    if (e.key === SESSION_KEY) void ctx.session.adopt(e.newValue);
  });
  ctx.session.onChange((me) => {
    if (me !== null && me.kind !== 'guest' && screen.name === 'signIn') {
      trackSignedIn(telemetry.analytics, me.kind);
      dispatch({ type: 'signedIn' });
    }
  });
  week().then(
    (wb) => trackLoaded(telemetry.analytics, performance.now(), document.referrer, wb.week.number),
    () => trackLoaded(telemetry.analytics, performance.now(), document.referrer, null),
  );

  // Back from Stripe Checkout: straight to the shop, never the first-visit rookie job.
  const first =
    opts.startAt === null &&
    opts.checkout === null &&
    (opts.forceFirstVisit || isFirstVisit(store));
  // Start downloading what the next screen needs while the first one draws.
  void localBuilding(ROOKIE_BUILDING);
  void assets(first ? ROOKIE_BUILDING : 'building-001');
  dispatch({ type: 'booted', firstVisit: first });
  if (opts.startAt !== null) DEV_STARTS[opts.startAt].forEach(dispatch);
  else if (opts.checkout !== null) dispatch({ type: 'checkoutReturned', checkout: opts.checkout });
  ads.loading(false);

  void afterBoot(ctx, opts.magicToken, () => {
    if (screen.name === 'week' || screen.name === 'title') refresh();
  });
}
