// Building content, loaded lazily so each building's JSON is its own chunk.
// The JSON comes from our Tiled converter (pnpm build:content); createRun validates it with
// assertValidBuilding. Shape checking with zod arrives with packages/shared/src/schemas.ts.
import type { Building } from '@one-job/sim';

const LOADERS: Readonly<Record<string, () => Promise<{ default: unknown }>>> = {
  'building-001': () => import('../../../../content/buildings/building-001.json'),
  'building-002': () => import('../../../../content/buildings/building-002.json'),
  'building-003': () => import('../../../../content/buildings/building-003.json'),
  rookie: () => import('../../../../content/buildings/rookie.json'),
};

export const DEFAULT_BUILDING = 'building-001';
/**
 * The weekly buildings in launch order: on a fresh schedule week N plays the Nth (the server picks
 * never-run buildings lowest id first, apps/server/src/weeks/schedule.ts).
 */
export const WEEKLY_BUILDINGS: readonly string[] = ['building-001', 'building-002', 'building-003'];

/** The week a building opens in the launch rotation (1-based), or null if it is not weekly. */
export function launchWeek(id: string): number | null {
  const i = WEEKLY_BUILDINGS.indexOf(id);
  return i < 0 ? null : i + 1;
}
/** The rookie job's tutorial building (content/tiled/rookie.tmj). */
export const ROOKIE_BUILDING = 'rookie';

export async function loadBuilding(id: string): Promise<Building> {
  const load = LOADERS[id];
  if (load === undefined) throw new Error(`Unknown building ${id}`);
  const mod = await load();
  return mod.default as Building;
}
