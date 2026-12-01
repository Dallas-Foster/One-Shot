// Bundled buildings and loaded game assets, each fetched once per page. Assets are keyed by the
// vault set piece they need; if they fail to load the game runs on placeholders.
import type { Building } from '@one-job/sim';
import { loadBuilding } from '../game/buildings';
import { emptyAssets, loadGameAssets, vaultFileFor, type GameAssets } from '../render/assets';

export type ContentCache = {
  localBuilding(id: string): Promise<Building>;
  assets(buildingId: string): Promise<GameAssets>;
};

export function createContentCache(): ContentCache {
  const buildings = new Map<string, Promise<Building>>();
  const assetCache = new Map<string, Promise<GameAssets>>();
  return {
    localBuilding(id) {
      let p = buildings.get(id);
      if (p === undefined) buildings.set(id, (p = loadBuilding(id)));
      return p;
    },
    assets(id) {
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
    },
  };
}
