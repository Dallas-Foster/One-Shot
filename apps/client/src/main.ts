// Client entry: wire the DOM and start the app shell (app/app.ts), which shows the title, or the
// rookie job on a first visit.
// Dev URL options: ?seed=<int>, ?floors=<1–3> (unlocked floors, overriding the week calendar),
// ?day=0–6 (pin the weekday of the mocked week: 0 = Mon, 4–6 = ranked window),
// ?first=1 (replay the first-visit flow), ?screen=title|week|entry|settings|shop (dev builds: open that
// screen as a returning player), ?mask=<item id> (equipped mask until profiles exist),
// ?cams=hint|full|off (camera cones; full previews the Scout Cam reward), ?zoom=0|1|2,
// ?spawn=floor,x,y (dev builds: dry runs start on that tile, e.g. ?spawn=2,25,24; never submitted),
// ?building=<id> (dev builds: the week plays that bundled building, e.g. building-003; never submitted).
// ?magic=<token> is the sign-in link from the email; it is removed from the address bar at once.
// ?shop=success|cancel&item=<id> is Stripe Checkout sending the player back to the shop (removed too).
// The API lives at VITE_API_URL (default http://127.0.0.1:8787 in dev, same origin /api otherwise).
// The build is the Vite mode: site (default) or crazygames (`pnpm dev:crazygames`), which loads
// the CrazyGames SDK and turns on its ads and sign-in (platform/).
import './style.css';
import './ui/styles.css';
import './ui/screens/screens.css';
import './ui/screens/ranked.css';
import './ui/screens/shop.css';
import { DEV_STARTS, startApp, type DevStart } from './app/app';
import { browserStore } from './app/storage';
import { platformName } from './platform/index';
import type { CameraConeMode } from './render/fx';
import type { CheckoutReturn } from './app/state';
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

/** Read ?magic= and drop it from the address bar, so a reload or a shared URL never reuses it. */
function takeMagicToken(params: URLSearchParams): string | null {
  const token = params.get('magic');
  if (token === null) return null;
  const url = new URL(window.location.href);
  url.searchParams.delete('magic');
  window.history.replaceState(null, '', url);
  return token;
}

/** Read ?shop=success|cancel&item= (Stripe Checkout sending the player back) and drop them. */
function takeCheckoutReturn(params: URLSearchParams): CheckoutReturn | null {
  const status = params.get('shop');
  const itemId = params.get('item');
  if ((status !== 'success' && status !== 'cancel') || itemId === null) return null;
  const url = new URL(window.location.href);
  for (const k of ['shop', 'item', 'session_id']) url.searchParams.delete(k);
  window.history.replaceState(null, '', url);
  return { status, itemId };
}

function spawnParam(raw: string | null): { floor: number; x: number; y: number } | null {
  if (!import.meta.env.DEV || raw === null) return null;
  const [floor, x, y] = raw.split(',').map(Number);
  const ok = [floor, x, y].every((n) => Number.isInteger(n) && (n ?? -1) >= 0);
  return ok ? { floor: floor ?? 0, x: x ?? 0, y: y ?? 0 } : null;
}

function apiUrl(): string {
  const configured = import.meta.env.VITE_API_URL;
  if (configured !== undefined && configured !== '') return configured;
  return import.meta.env.DEV ? 'http://127.0.0.1:8787' : '/api';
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
      platform: platformName(import.meta.env.MODE),
      apiUrl: apiUrl(),
      magicToken: takeMagicToken(params),
      checkout: takeCheckoutReturn(params),
      seed: intParam(params, 'seed') ?? 1,
      maskId: params.get('mask') ?? DEFAULT_MASK,
      cameraCones: cameraConeMode(params.get('cams')),
      zoom: intParam(params, 'zoom') ?? 1,
      day: day !== null && day >= 0 && day <= 6 ? day : null,
      floors: intParam(params, 'floors'),
      forceFirstVisit: params.get('first') === '1',
      startAt: devStart(params.get('screen')),
      spawn: spawnParam(params.get('spawn')),
      building: import.meta.env.DEV ? params.get('building') : null,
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
