// The app shell: owns the current Screen (state.ts), renders menu screens into the screen layer,
// and starts or stops practice runs on the canvas. All flow decisions live in transition(); this
// file only performs the side effects for entering and leaving screens.
import type { Building } from '@one-job/sim';
import { ROOKIE_BUILDING, loadBuilding } from '../game/buildings';
import type { RunResult } from '../game/result';
import { emptyAssets, loadGameAssets, vaultFileFor, type GameAssets } from '../render/assets';
import type { CameraConeMode } from '../render/fx';
import { debriefModel, renderDebrief } from '../ui/screens/debrief';
import { button, h, mount } from '../ui/screens/dom';
import { entryModel, renderEntry } from '../ui/screens/entry';
import { renderResults, resultsModel } from '../ui/screens/results';
import { renderSettings, settingsModel } from '../ui/screens/settings';
import { renderTitle, titleModel } from '../ui/screens/title';
import { renderWeek, weekModel } from '../ui/screens/week';
import { startRunApp, type GameElements } from './game-app';
import { atWeekDay, mockWeek, unlockedFloorCount } from './mock-week';
import { BOOT, transition, type Action, type Screen } from './state';
import {
  isFirstVisit,
  loadSettings,
  markRookieDone,
  practiceBest,
  recordPractice,
  saveSettings,
  type KeyValueStore,
} from './storage';

export type AppDom = GameElements & { stage: HTMLElement; screen: HTMLElement };

export type AppOptions = {
  seed: number;
  maskId: string;
  cameraCones: CameraConeMode;
  revealCode: boolean; // dev aid: dry runs show the next dial number (the rookie job always does)
  zoom: number;
  day: number | null; // ?day= pins the weekday for the mocked week
  floors: number | null; // ?floors= overrides the unlocked floor count
  forceFirstVisit: boolean; // ?first=1 replays the first-visit flow
  startAt: DevStart | null; // ?screen= (dev builds): open a menu screen as a returning player
};

/** Menu screens a dev URL can open directly, and the actions that reach each from the title. */
export const DEV_STARTS = {
  title: [],
  week: [{ type: 'play' }],
  entry: [{ type: 'play' }, { type: 'dryRun' }],
  settings: [{ type: 'settings' }],
} as const satisfies Record<string, readonly Action[]>;
export type DevStart = keyof typeof DEV_STARTS;

export function startApp(dom: AppDom, opts: AppOptions, store: KeyValueStore): void {
  const week = mockWeek();
  let screen: Screen = BOOT;
  let stopRun: (() => void) | null = null;
  let visit = 0; // bumps on every screen change so late async work can tell it is stale
  const prevBests = new WeakMap<RunResult, number | null>();

  const buildings = new Map<string, Promise<Building>>();
  const building = (id: string): Promise<Building> => {
    let p = buildings.get(id);
    if (p === undefined) buildings.set(id, (p = loadBuilding(id)));
    return p;
  };
  const assetCache = new Map<string, Promise<GameAssets>>();
  const assets = (id: string): Promise<GameAssets> => {
    const key = vaultFileFor(id) ?? 'none';
    let p = assetCache.get(key);
    if (p === undefined) {
      p = loadGameAssets(id).catch((err: unknown) => {
        console.warn('assets unavailable, using placeholders:', err);
        return emptyAssets();
      });
      assetCache.set(key, p);
    }
    return p;
  };
  const now = (): number => (opts.day === null ? Date.now() : atWeekDay(Date.now(), opts.day));

  function dispatch(a: Action): void {
    if (a.type === 'runEnded') {
      if (a.result.mode === 'rookie') markRookieDone(store);
      prevBests.set(a.result, practiceBest(store, a.result.buildingId));
      recordPractice(store, a.result);
    }
    if (a.type === 'quitRun' && screen.name === 'run' && screen.mode === 'rookie') {
      markRookieDone(store);
    }
    const next = transition(screen, a);
    if (next === screen) return;
    leave();
    screen = next;
    visit++;
    enter(next, visit);
  }

  function leave(): void {
    stopRun?.();
    stopRun = null;
    dom.overlay.hidden = true;
  }

  /** Run async screen setup; drop the result if the player has moved on. */
  function later<T>(id: number, work: Promise<T>, then: (v: T) => void): void {
    mount(dom.screen, 'loading', h('p', 'loading', 'Loading…'));
    work.then(
      (v) => {
        if (id === visit) then(v);
      },
      (err: unknown) => {
        if (id !== visit) return;
        console.error(err);
        mount(
          dom.screen,
          'error',
          h('p', 'detail', `Could not load: ${err instanceof Error ? err.message : String(err)}`),
          button('Back', () => dispatch({ type: 'back' }), { primary: true }),
        );
      },
    );
  }

  function enter(s: Screen, id: number): void {
    const root = dom.screen;
    switch (s.name) {
      case 'boot':
        return;
      case 'title':
        renderTitle(root, titleModel(week), {
          play: () => dispatch({ type: 'play' }),
          profile: () => dispatch({ type: 'settings' }),
        });
        return;
      case 'week':
        later(id, building(week.buildingId), (b) =>
          renderWeek(root, weekModel(b, week, now(), practiceBest(store, b.id)), {
            dryRun: () => dispatch({ type: 'dryRun' }),
            rookie: () => dispatch({ type: 'rookie' }),
            profile: () => dispatch({ type: 'settings' }),
            back: () => dispatch({ type: 'back' }),
          }),
        );
        return;
      case 'entry':
        later(id, building(week.buildingId), (b) =>
          renderEntry(root, entryModel(b, unlocked(b)), {
            pick: (entry) => dispatch({ type: 'pickEntry', entry }),
            back: () => dispatch({ type: 'back' }),
          }),
        );
        return;
      case 'run':
        startRun(s.mode, s.entry, id);
        return;
      case 'results':
        renderResults(root, resultsModel(s.result, prevBests.get(s.result) ?? null), {
          retry: () => dispatch({ type: 'retry' }),
          debrief: () => dispatch({ type: 'debrief' }),
          continue: () => dispatch({ type: 'continue' }),
        });
        return;
      case 'debrief':
        renderDebrief(root, debriefModel(s.result), {
          back: () => dispatch({ type: 'back' }),
          continue: () => dispatch({ type: 'continue' }),
        });
        return;
      case 'settings':
        renderSettings(root, settingsModel(loadSettings(store)), {
          change: (next) => saveSettings(store, next),
          back: () => dispatch({ type: 'back' }),
        });
        return;
    }
  }

  function unlocked(b: Building): number {
    const n = opts.floors ?? unlockedFloorCount(b.unlockDay, now());
    return Math.min(b.floors.length, Math.max(1, n));
  }

  function startRun(mode: 'rookie' | 'dry', entry: number, id: number): void {
    const bid = mode === 'rookie' ? ROOKIE_BUILDING : week.buildingId;
    later(id, Promise.all([building(bid), assets(bid)]), ([b, a]) => {
      dom.screen.hidden = true;
      dom.screen.replaceChildren();
      dom.stage.hidden = false;
      stopRun = startRunApp(dom, b, a, {
        seed: opts.seed,
        entry,
        unlockedFloors: mode === 'rookie' ? b.floors.length : unlocked(b),
        mode,
        maskId: opts.maskId,
        cameraCones: opts.cameraCones,
        revealCode: mode === 'rookie' || opts.revealCode,
        zoom: opts.zoom,
        guide: mode === 'rookie',
        quitLabel: mode === 'rookie' ? 'Skip rookie job' : 'Quit to week',
        onEnd: (result) => dispatch({ type: 'runEnded', result }),
        onQuit: () => dispatch({ type: 'quitRun' }),
      });
    });
  }

  // Esc goes back on menu screens; during a run the game's own input owns Esc (pause).
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || screen.name === 'run' || e.repeat) return;
    dispatch({ type: 'back' });
  });

  const first = opts.startAt === null && (opts.forceFirstVisit || isFirstVisit(store));
  // Start downloading what the next screen needs while the first one draws.
  void building(first ? ROOKIE_BUILDING : week.buildingId);
  void assets(first ? ROOKIE_BUILDING : week.buildingId);
  dispatch({ type: 'booted', firstVisit: first });
  if (opts.startAt !== null) DEV_STARTS[opts.startAt].forEach(dispatch);
}
