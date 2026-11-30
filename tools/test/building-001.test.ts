// Building 1 (version 2): the Tiled map matches its spec (tools/maps/building-001.ts), the
// committed JSON matches the map, it meets its brief (harder, furnished, getaway outside), runs
// in the sim, and the validator rejects broken variants of it.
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
import { tiledDocument } from '../gen-maps';
import { BUILDING_001 } from '../maps/building-001';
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
  it('has a Tiled map up to date with its spec (run pnpm build:maps if not)', () => {
    const text = readFileSync(TMJ, 'utf8').replace(/\r\n/g, '\n');
    expect(text).toBe(`${JSON.stringify(tiledDocument(BUILDING_001), null, 1)}\n`);
  });

  it('is up to date with its Tiled map (run pnpm build:content if not)', () => {
    const result = buildMap(TMJ);
    expect(result.errors).toEqual([]);
    expect(readFileSync(JSON_PATH, 'utf8').replace(/\r\n/g, '\n')).toBe(result.json);
  });

  it('is a furnished 3-floor bank of 46×36 with 8 guards, 7 cameras and 2 keycard doors', () => {
    const b = committed();
    expect(b.version).toBe(2);
    expect(b.floors.map((f) => [f.width, f.height])).toEqual([
      [46, 36],
      [46, 36],
      [46, 36],
    ]);
    expect(b.unlockDay).toEqual([0, 0, 0]);
    expect(b.guards).toHaveLength(8);
    expect(b.cameras).toHaveLength(7);
    const keycardDoors = b.floors
      .flatMap((f) => f.tiles)
      .filter((t) => t === Tile.RedDoor || t === Tile.BlueDoor);
    expect(keycardDoors).toHaveLength(2);
    expect(b.keycards.map((k) => k.color).sort()).toEqual(['blue', 'red']);
    expect(b.loot).toHaveLength(13);
    expect(b.entries).toHaveLength(2);
    expect(b.exits.length).toBeGreaterThanOrEqual(2);
    // Furnished: plenty of cover on every floor, each solid piece on cover tiles.
    b.floors.forEach((f) => {
      expect(f.tiles.filter((t) => t === Tile.Cover).length).toBeGreaterThan(20);
    });
    expect((b.decor ?? []).length).toBeGreaterThan(150);
    expect(checkBuilding(b)).toEqual([]);
  });

  it('parks the getaway van outside the building, and lands the helicopter on the roof', () => {
    const b = committed();
    // Outside = floor tiles that reach the edge of the map without crossing a wall.
    const f = b.floors[0];
    if (f === undefined) throw new Error('no ground floor');
    const outside = new Set<number>();
    const queue: number[] = [];
    for (let i = 0; i < f.tiles.length; i++) {
      const x = i % f.width;
      const y = Math.trunc(i / f.width);
      const edge = x === 0 || y === 0 || x === f.width - 1 || y === f.height - 1;
      if (edge && f.tiles[i] === Tile.Floor) queue.push(i);
    }
    for (const i of queue) outside.add(i);
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q] ?? 0;
      const x = i % f.width;
      for (const n of [i - 1, i + 1, i - f.width, i + f.width]) {
        if (n < 0 || n >= f.tiles.length || outside.has(n)) continue;
        if (Math.abs((n % f.width) - x) > 1 || f.tiles[n] !== Tile.Floor) continue;
        outside.add(n);
        queue.push(n);
      }
    }
    const van = b.exits.find((e) => e.type === 'van');
    expect(van?.floor).toBe(0);
    expect(outside.has((van?.y ?? 0) * f.width + (van?.x ?? 0))).toBe(true);
    for (const e of b.entries) expect(outside.has(e.y * f.width + e.x)).toBe(true);
    expect(b.exits.find((e) => e.type === 'heli')?.floor).toBe(b.floors.length - 1);
  });

  it('runs in the sim from both entries, and a player idling at either entry is not caught', () => {
    const b = committed();
    b.entries.forEach((_, entry) => {
      const s = createRun(b, { seed: 7, entry, unlockedFloors: 3, mode: 'dry' });
      for (let t = 0; t < 900; t++) step(s, 0);
      expect(s.tick).toBe(900);
      expect(s.status).toBe(RunStatus.Running);
      expect(s.guards.map((g) => g.suspicion)).toEqual(b.guards.map(() => 0));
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
      'vault door (9, 11) on floor 2 is not reachable from entry "Front door"',
    );
  });
});
