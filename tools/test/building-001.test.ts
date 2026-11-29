// Building 1 (T10): the committed JSON matches its Tiled source, meets the ticket's shape, runs in
// the sim, and the validator rejects broken variants of it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRun } from '../../packages/sim/src/run';
import { step } from '../../packages/sim/src/step';
import { RunStatus, Tile, type Building } from '../../packages/sim/src/types';
import { convertMap } from '../tiled/convert';
import type { TiledMap, TiledTileset } from '../tiled/tiled-types';
import { checkBuilding } from '../tiled/validate';
import { BUILDINGS_DIR, TILED_DIR, buildMap } from '../tiled-to-building';
import { withTile } from './tiled-helpers';

const TMJ = join(TILED_DIR, 'building-001.tmj');
const JSON_PATH = join(BUILDINGS_DIR, 'building-001.json');

function committed(): Building {
  return JSON.parse(readFileSync(JSON_PATH, 'utf8')) as Building;
}

/** The parsed .tmj and its tileset, for building broken variants. */
function source(): { map: TiledMap; tileset: TiledTileset } {
  return {
    map: JSON.parse(readFileSync(TMJ, 'utf8')) as TiledMap,
    tileset: JSON.parse(readFileSync(join(TILED_DIR, 'tileset.tsj'), 'utf8')) as TiledTileset,
  };
}

describe('building-001', () => {
  it('is up to date with its Tiled map (run pnpm build:content if not)', () => {
    const result = buildMap(TMJ);
    expect(result.errors).toEqual([]);
    expect(readFileSync(JSON_PATH, 'utf8').replace(/\r\n/g, '\n')).toBe(result.json);
  });

  it('is a 3-floor bank of 40×30 floors with 4 guards, 3 cameras, 1 keycard door and 10 loot', () => {
    const b = committed();
    expect(b.floors.map((f) => [f.width, f.height])).toEqual([
      [40, 30],
      [40, 30],
      [40, 30],
    ]);
    expect(b.unlockDay).toEqual([0, 1, 2]);
    expect(b.guards).toHaveLength(4);
    expect(b.cameras).toHaveLength(3);
    const keycardDoors = b.floors
      .flatMap((f) => f.tiles)
      .filter((t) => t === Tile.RedDoor || t === Tile.BlueDoor);
    expect(keycardDoors).toHaveLength(1);
    expect(b.keycards).toHaveLength(1);
    expect(b.loot).toHaveLength(10);
    expect(b.entries).toHaveLength(2);
    expect(b.exits.length).toBeGreaterThanOrEqual(2);
    expect(checkBuilding(b)).toEqual([]);
  });

  it('runs in the sim from both entries, and a player idling at either entry is not caught', () => {
    const b = committed();
    b.entries.forEach((_, entry) => {
      const s = createRun(b, { seed: 7, entry, unlockedFloors: 3, mode: 'dry' });
      for (let t = 0; t < 900; t++) step(s, 0);
      expect(s.tick).toBe(900);
      expect(s.status).toBe(RunStatus.Running);
      expect(s.guards.map((g) => g.suspicion)).toEqual([0, 0, 0, 0]);
    });
  });

  it('cannot be built without its exits', () => {
    const { map, tileset } = source();
    const strip = (layers: TiledMap['layers']): void => {
      for (const l of layers) {
        if (l.name.startsWith('exits-')) l.objects = [];
        strip(l.layers ?? []);
      }
    };
    strip(map.layers);
    const { building } = convertMap(map, [tileset], 'building-001');
    expect(building).not.toBeNull();
    expect(checkBuilding(building as Building)).toEqual(['needs at least 2 exits, has 0']);
  });

  it('rejects the vault when the red door that guards it becomes a wall', () => {
    const b = committed();
    const f = b.floors[2];
    const door = f?.tiles.indexOf(Tile.RedDoor) ?? -1;
    const width = f?.width ?? 1;
    const walled = withTile(b, 2, door % width, Math.trunc(door / width), Tile.Wall);
    expect(checkBuilding(walled)).toContain(
      'vault door (7, 9) on floor 2 is not reachable from entry "Front door"',
    );
  });
});
