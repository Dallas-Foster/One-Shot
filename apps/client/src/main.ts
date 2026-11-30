// Client entry: load building 1 and its assets, then start a dry run. Screens and flow arrive in T13.
// Dev URL options: ?entry=0|1 (entry point), ?seed=<int>, ?floors=<1–3> (unlocked floors),
// ?mask=<item id> (equipped mask until profiles exist), ?cams=hint|full|off (camera cones;
// full previews the Scout Cam reward),
// ?zoom=0|1|2 (starting zoom level).
import './style.css';
import { startDryRunApp } from './app/game-app';
import { DEFAULT_BUILDING, loadBuilding } from './game/buildings';
import { emptyAssets, loadGameAssets } from './render/assets';
import type { CameraConeMode } from './render/fx';
import { DEFAULT_MASK } from './render/masks';

function intParam(params: URLSearchParams, name: string, fallback: number): number {
  const raw = params.get(name);
  const n = raw === null ? NaN : Number(raw);
  return Number.isInteger(n) ? n : fallback;
}

function cameraConeMode(raw: string | null): CameraConeMode {
  return raw === 'full' || raw === 'off' ? raw : 'hint';
}

function byId<T extends HTMLElement>(id: string, type: { new (): T }): T {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`#${id} is missing from index.html`);
  return el;
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const building = await loadBuilding(DEFAULT_BUILDING);
  // Models are small and load in parallel with fonts; any that fail fall back to placeholders.
  const assets = await loadGameAssets(building.id).catch((err: unknown) => {
    console.warn('assets unavailable, using placeholders:', err);
    return emptyAssets();
  });
  startDryRunApp(
    {
      canvas: byId('game', HTMLCanvasElement),
      hud: byId('hud', HTMLElement),
      overlay: byId('overlay', HTMLElement),
      fps: import.meta.env.DEV ? byId('fps', HTMLElement) : null,
    },
    building,
    assets,
    {
      seed: intParam(params, 'seed', 1),
      entry: intParam(params, 'entry', 0),
      unlockedFloors: intParam(params, 'floors', building.floors.length),
      maskId: params.get('mask') ?? DEFAULT_MASK,
      cameraCones: cameraConeMode(params.get('cams')),
      // No spec yet says how the vault code is found; dev builds show the next number (T11 note).
      revealCode: import.meta.env.DEV,
      zoom: intParam(params, 'zoom', 1),
    },
  );
}

boot().catch((err: unknown) => {
  const overlay = document.getElementById('overlay');
  if (overlay !== null) {
    overlay.hidden = false;
    overlay.textContent = `Could not start: ${err instanceof Error ? err.message : String(err)}`;
  }
  console.error(err);
});
