// A parsed Tiled map → a sim Building (docs/tiled.md). Pure: file reading lives in the CLI.
import type { Building } from '../../packages/sim/src/types';
import { gidLookup, readFloors } from './layers';
import { readObjects } from './objects';
import {
  intListProp,
  intProp,
  stringProp,
  type Report,
  type TiledMap,
  type TiledTileset,
} from './tiled-types';

export type ConvertResult = { building: Building | null; errors: string[] };

/**
 * Converts one map. `id` is the building id (the file name without .tmj); `tilesets[i]` is the
 * resolved tileset for map.tilesets[i]. Returns the building only if there were no errors.
 */
export function convertMap(
  map: TiledMap,
  tilesets: readonly TiledTileset[],
  id: string,
): ConvertResult {
  const errors: string[] = [];
  const err: Report = (msg) => {
    errors.push(msg);
  };

  const floors = readFloors(map, gidLookup(map, tilesets, err), err);
  const objects = readObjects(map, floors.length, err);
  const name = stringProp(map.properties, 'name', 'map', err);
  const unlockDay = intListProp(map.properties, 'unlockDay', 'map', err);
  const version = intProp(map.properties, 'version', 'map', err, 1);
  if (objects.vault === null && !errors.some((e) => e.includes('vault'))) {
    err('there is no vault: add a point to a vault-N object layer on the vault door tile');
  }

  if (
    errors.length > 0 ||
    name === null ||
    unlockDay === null ||
    version === null ||
    objects.vault === null
  ) {
    return { building: null, errors };
  }
  const building: Building = {
    id,
    name,
    version,
    floors,
    unlockDay,
    entries: objects.entries,
    guards: objects.guards,
    cameras: objects.cameras,
    keycards: objects.keycards,
    loot: objects.loot,
    vault: objects.vault,
    exits: objects.exits,
    policeSpawns: objects.policeSpawns,
    decor: objects.decor,
  };
  return { building, errors };
}
