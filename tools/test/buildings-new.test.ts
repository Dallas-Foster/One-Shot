// Buildings 2 and 3: each Tiled map matches its spec (tools/maps/), each committed JSON matches its
// map, each passes every content rule, parks its getaways outside, is safe to idle at either entry,
// and plays differently from the others (its own shape, vault model and getaways).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRun } from '../../packages/sim/src/run';
import { step } from '../../packages/sim/src/step';
import { RunStatus, Tile, type Building, type Floor } from '../../packages/sim/src/types';
import { checkBuilding } from '../tiled/validate';
import { BUILDINGS_DIR, TILED_DIR, buildMap } from '../tiled-to-building';
import { readWeeklyBuildings } from '../seed-db';
import { tiledDocument } from '../gen-maps';
import { BUILDING_002 } from '../maps/building-002';
import { BUILDING_003 } from '../maps/building-003';
import type { MapSpec } from '../maps/to-tiled';

const committed = (id: string): Building =>
  JSON.parse(readFileSync(join(BUILDINGS_DIR, `${id}.json`), 'utf8')) as Building;

/** Floor tiles that reach the map edge without crossing a wall (the street, quay, roof…). */
export function outsideTiles(f: Floor): Set<number> {
  const open = (i: number): boolean => f.tiles[i] === Tile.Floor;
  const seen = new Set<number>();
  const queue: number[] = [];
  for (let i = 0; i < f.tiles.length; i++) {
    const x = i % f.width;
    const y = Math.trunc(i / f.width);
    const edge = x === 0 || y === 0 || x === f.width - 1 || y === f.height - 1;
    if (edge && open(i)) queue.push(i);
  }
  for (const i of queue) seen.add(i);
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q] ?? 0;
    const x = i % f.width;
    for (const n of [i - 1, i + 1, i - f.width, i + f.width]) {
      if (n < 0 || n >= f.tiles.length || seen.has(n)) continue;
      if (Math.abs((n % f.width) - x) > 1 || !open(n)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return seen;
}

const isOutside = (b: Building, s: { floor: number; x: number; y: number }): boolean => {
  const f = b.floors[s.floor];
  return f !== undefined && outsideTiles(f).has(s.y * f.width + s.x);
};

const CASES: readonly { spec: MapSpec; brief: RegExp }[] = [
  { spec: BUILDING_002, brief: /Auction House/ },
  { spec: BUILDING_003, brief: /Data Exchange/ },
];

describe.each(CASES)('$spec.id', ({ spec, brief }) => {
  const tmj = join(TILED_DIR, `${spec.id}.tmj`);

  it('has a Tiled map up to date with its spec (run pnpm build:maps if not)', () => {
    const text = readFileSync(tmj, 'utf8').replace(/\r\n/g, '\n');
    expect(text).toBe(`${JSON.stringify(tiledDocument(spec), null, 1)}\n`);
  });

  it('is up to date with its Tiled map (run pnpm build:content if not)', () => {
    const result = buildMap(tmj);
    expect(result.errors).toEqual([]);
    const json = readFileSync(join(BUILDINGS_DIR, `${spec.id}.json`), 'utf8');
    expect(json.replace(/\r\n/g, '\n')).toBe(result.json);
  });

  it('passes every content rule, open all week, furnished, with both keycards in play', () => {
    const b = committed(spec.id);
    expect(b.name).toMatch(brief);
    expect(checkBuilding(b)).toEqual([]);
    expect(b.unlockDay.every((d) => d === 0)).toBe(true);
    expect(b.guards.length).toBeGreaterThanOrEqual(8);
    expect(b.cameras.length).toBeGreaterThanOrEqual(7);
    expect(b.keycards.map((k) => k.color).sort()).toEqual(['blue', 'red']);
    const doors = b.floors.flatMap((f) => f.tiles);
    expect(doors.filter((t) => t === Tile.RedDoor)).toHaveLength(1);
    expect(doors.filter((t) => t === Tile.BlueDoor)).toHaveLength(1);
    expect(b.loot.filter((l) => l.inVault).length).toBeGreaterThanOrEqual(5);
    expect((b.decor ?? []).length).toBeGreaterThan(80);
  });

  it('starts both entries outside and parks every ground getaway outside', () => {
    const b = committed(spec.id);
    for (const e of b.entries) expect(isOutside(b, e), e.name).toBe(true);
    for (const x of b.exits) expect(isOutside(b, x), x.type).toBe(true);
  });

  it('runs from both entries, and a player idling at either entry is not caught', () => {
    const b = committed(spec.id);
    b.entries.forEach((e, entry) => {
      const s = createRun(b, { seed: 7, entry, unlockedFloors: b.floors.length, mode: 'dry' });
      for (let t = 0; t < 900; t++) step(s, 0);
      expect(s.status, e.name).toBe(RunStatus.Running);
      expect(
        s.guards.every((g) => g.suspicion === 0),
        e.name,
      ).toBe(true);
    });
  });
});

describe('the rotation', () => {
  it('has three weekly buildings that play differently', () => {
    const all = readWeeklyBuildings() as Building[];
    expect(all.map((b) => b.id)).toEqual(['building-001', 'building-002', 'building-003']);
    const shapes = all.map(
      (b) => `${b.floors.length}×${b.floors[0]?.width}×${b.floors[0]?.height}`,
    );
    expect(new Set(shapes).size).toBe(3); // floor count and footprint all differ
    expect(new Set(all.map((b) => b.vault.code.join('-'))).size).toBe(3);
    const [, auction, tower] = all;
    // The auction house is the river job: two wide floors, out by boat or van, no roof.
    expect(auction?.floors).toHaveLength(2);
    expect(auction?.exits.map((x) => x.type).sort()).toEqual(['boat', 'van']);
    // The tower is the vertical job: four floors, a way in and a way out at the top and bottom.
    const top = (tower?.floors.length ?? 0) - 1;
    expect(top).toBe(3);
    expect(tower?.entries.map((e) => e.floor).sort()).toEqual([0, top]);
    expect(tower?.exits.map((x) => x.floor).sort()).toEqual([0, top]);
  });
});
