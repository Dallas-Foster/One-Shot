// What every screen's enter function shares (app.ts builds it): the DOM, options, the API and
// session, the current visit, cached week data and buildings, and the runs in progress.
import type { Building } from '@one-job/sim';
import type { RunResult } from '../game/result';
import type { KeyBindings } from '../game/keys';
import type { RankedRunner, Runner, Timers } from '../game/runner';
import type { UploadDeps } from '../game/uploader';
import type { AudioEngine } from '../audio/audio';
import type { Telemetry } from '../analytics/browser';
import type { GameAssets } from '../render/assets';
import type { Ads } from '../platform/ads';
import type { Platform, PlatformName } from '../platform/index';
import type { CameraConeMode } from '../render/fx';
import { button, h, mount } from '../ui/screens/dom';
import type { Api } from './api';
import type { GameElements } from './game-app';
import type { Session } from './session';
import type { Action, CheckoutReturn, Screen } from './state';
import { loadSettings, type KeyValueStore } from './storage';
import type { WeekBundle } from './week-data';

export type AppDom = GameElements & { stage: HTMLElement; screen: HTMLElement };

export type AppOptions = {
  platform: PlatformName; // the Vite mode: site or crazygames
  apiUrl: string;
  seed: number;
  maskId: string; // fallback mask until the profile says otherwise (?mask= in dev)
  cameraCones: CameraConeMode;
  zoom: number;
  day: number | null; // ?day= pins the weekday when offline
  floors: number | null; // ?floors= overrides the unlocked floor count when offline
  forceFirstVisit: boolean; // ?first=1 replays the first-visit flow
  startAt: DevStart | null; // ?screen= (dev builds): open a menu screen as a returning player
  magicToken: string | null; // ?magic= from a sign-in email
  checkout: CheckoutReturn | null; // ?shop= when Stripe Checkout sends the player back
  /** ?spawn=floor,x,y (dev builds): dry runs start on that tile and are never submitted. */
  spawn: { floor: number; x: number; y: number } | null;
  /** ?building=<id> (dev builds): the week plays that bundled building; dry runs not submitted. */
  building?: string | null;
};

/** Menu screens a dev URL can open directly, and the actions that reach each from the title. */
export const DEV_STARTS = {
  title: [],
  week: [{ type: 'play' }],
  entry: [{ type: 'play' }, { type: 'dryRun' }],
  settings: [{ type: 'settings' }],
  shop: [{ type: 'shop' }],
} as const satisfies Record<string, readonly Action[]>;
export type DevStart = keyof typeof DEV_STARTS;

/** Undo whatever a screen started (timers, listeners) when it is left. */
export type Cleanup = () => void;

export type AppCtx = {
  readonly dom: AppDom;
  readonly opts: AppOptions;
  readonly store: KeyValueStore;
  readonly api: Api;
  readonly session: Session;
  readonly platform: Platform;
  /** Every ad goes through here (placements.ts rules), never straight to the platform. */
  readonly ads: Ads;
  /** Music and sound effects (audio/audio.ts); muted while an ad plays. */
  readonly audio: AudioEngine;
  /** Analytics (only with consent) and error reports (analytics/browser.ts). */
  readonly telemetry: Telemetry;
  readonly uploadDeps: UploadDeps;
  readonly timers: Timers;
  dispatch(a: Action): void;
  screen(): Screen;
  /** True while the player is still on the screen entered as visit `id`. */
  isCurrent(id: number): boolean;
  /** Run async screen setup; drop the result if the player has moved on. */
  later<T>(id: number, work: Promise<T>, then: (v: T) => void): void;
  /** Server-corrected time (or the ?day= pinned time offline). */
  now(): number;
  /** This week's data; refresh = fetch again rather than reuse the last answer. */
  week(refresh?: boolean): Promise<WeekBundle>;
  lastWeek(): WeekBundle | null;
  localBuilding(id: string): Promise<Building>;
  assets(buildingId: string): Promise<GameAssets>;
  /** The equipped mask (profile), else the option. */
  maskId(): string;
  /** Hide the menus, show the canvas and play: returns the stop function. */
  showRun(start: () => Cleanup): Cleanup;
  prevBests: WeakMap<RunResult, number | null>;
  /** Practice-board line per dry-run result, once POST /runs/dry answers. */
  dryRanks: WeakMap<RunResult, string>;
  practice: { runner: Runner; week: WeekBundle | null } | null;
  ranked: RankedRunner | null;
};

/** What every run passes to startRunApp: ads pause the sim; the pause menu stops gameplay. */
export function runHooks(ctx: AppCtx): {
  adPaused(): boolean;
  onPauseChange(paused: boolean): void;
  bloom: boolean;
  keys: KeyBindings;
  audio: AudioEngine;
} {
  return {
    audio: ctx.audio,
    adPaused: () => ctx.ads.playing(),
    onPauseChange: (paused) => ctx.ads.gameplay(!paused),
    bloom: loadSettings(ctx.store).bloom,
    keys: loadSettings(ctx.store).keys,
  };
}

/** The loading panel, and the error panel with Try again (re-enter) and Back. */
export function loadingPanel(root: HTMLElement): void {
  mount(root, 'loading', h('p', 'loading', 'Loading…'));
}

export function errorPanel(
  root: HTMLElement,
  err: unknown,
  retry: () => void,
  back: (() => void) | null,
): void {
  mount(
    root,
    'error',
    h('p', 'detail', `Could not load: ${err instanceof Error ? err.message : String(err)}`),
    button('Try again', retry, { primary: true }),
    back === null ? null : button('Back', back),
  );
}
