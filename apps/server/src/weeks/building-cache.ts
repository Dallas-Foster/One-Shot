// Building versions are immutable once stored (weeks replay against them), so each is loaded
// and parsed once per process. Shared by the week routes, dry runs and the validation job.
import type { Building } from '@one-job/sim';
import type { DbOrTx } from '../db/client';
import { loadBuilding } from './store';

export interface BuildingCache {
  get(id: string, version: number): Promise<Building>;
}

export function createBuildingCache(db: DbOrTx): BuildingCache {
  const cache = new Map<string, Promise<Building>>();
  return {
    get(id, version) {
      const key = `${id}@${version}`;
      let hit = cache.get(key);
      if (hit === undefined) {
        hit = loadBuilding(db, id, version);
        // A failed load (e.g. the row is missing) is retried next time.
        hit.catch(() => cache.delete(key));
        cache.set(key, hit);
      }
      return hit;
    },
  };
}
