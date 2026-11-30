// Client entry: wire the DOM and start the app shell (app/app.ts), which shows the title, or the
// rookie job on a first visit.
// Dev URL options: ?seed=<int>, ?floors=<1–3> (unlocked floors, overriding the week calendar),
// ?day=0–6 (pin the weekday of the mocked week: 0 = Mon, 4–6 = ranked window),
// ?first=1 (replay the first-visit flow), ?screen=title|week|entry|settings (dev builds: open that
// screen as a returning player), ?mask=<item id> (equipped mask until profiles exist),
// ?cams=hint|full|off (camera cones; full previews the Scout Cam reward), ?zoom=0|1|2.
import './style.css';
import './ui/styles.css';
import './ui/screens/screens.css';
import { DEV_STARTS, startApp, type DevStart } from './app/app';
import { browserStore } from './app/storage';
import type { CameraConeMode } from './render/fx';
import { DEFAULT_MASK } from './render/masks';

function intParam(params: URLSearchParams, name: string): number | null {
  const raw = params.get(name);
  const n = raw === null ? NaN : Number(raw);
  return Number.isInteger(n) ? n : null;
}

function devStart(raw: string | null): DevStart | null {
  if (!import.meta.env.DEV || raw === null) return null;
  return Object.keys(DEV_STARTS).includes(raw) ? (raw as DevStart) : null;
}

function cameraConeMode(raw: string | null): CameraConeMode {
  return raw === 'full' || raw === 'off' ? raw : 'hint';
}

function byId<T extends HTMLElement>(id: string, type: { new (): T }): T {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`#${id} is missing from index.html`);
  return el;
}

function boot(): void {
  const params = new URLSearchParams(window.location.search);
  const day = intParam(params, 'day');
  startApp(
    {
      stage: byId('stage', HTMLElement),
      canvas: byId('game', HTMLCanvasElement),
      hud: byId('hud', HTMLElement),
      overlay: byId('overlay', HTMLElement),
      screen: byId('screen', HTMLElement),
      fps: import.meta.env.DEV ? byId('fps', HTMLElement) : null,
    },
    {
      seed: intParam(params, 'seed') ?? 1,
      maskId: params.get('mask') ?? DEFAULT_MASK,
      cameraCones: cameraConeMode(params.get('cams')),
      // No spec yet says how the vault code is found in dry runs; dev builds show the next number.
      revealCode: import.meta.env.DEV,
      zoom: intParam(params, 'zoom') ?? 1,
      day: day !== null && day >= 0 && day <= 6 ? day : null,
      floors: intParam(params, 'floors'),
      forceFirstVisit: params.get('first') === '1',
      startAt: devStart(params.get('screen')),
    },
    browserStore(),
  );
}

try {
  boot();
} catch (err: unknown) {
  const screen = document.getElementById('screen');
  if (screen !== null) {
    screen.hidden = false;
    screen.textContent = `Could not start: ${err instanceof Error ? err.message : String(err)}`;
  }
  console.error(err);
}
