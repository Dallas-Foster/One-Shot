// Client entry: load building 1 and start a dry run. Screens and flow arrive in T13.
// Dev URL options: ?entry=0|1 (entry point), ?seed=<int>, ?floors=<1–3> (unlocked floors).
import './style.css';
import { startDryRunApp } from './app/game-app';
import { DEFAULT_BUILDING, loadBuilding } from './game/buildings';

function intParam(params: URLSearchParams, name: string, fallback: number): number {
  const raw = params.get(name);
  const n = raw === null ? NaN : Number(raw);
  return Number.isInteger(n) ? n : fallback;
}

function byId<T extends HTMLElement>(id: string, type: { new (): T }): T {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`#${id} is missing from index.html`);
  return el;
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const building = await loadBuilding(DEFAULT_BUILDING);
  startDryRunApp(
    {
      canvas: byId('game', HTMLCanvasElement),
      hud: byId('hud', HTMLElement),
      overlay: byId('overlay', HTMLElement),
      fps: import.meta.env.DEV ? byId('fps', HTMLElement) : null,
    },
    building,
    {
      seed: intParam(params, 'seed', 1),
      entry: intParam(params, 'entry', 0),
      unlockedFloors: intParam(params, 'floors', building.floors.length),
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
