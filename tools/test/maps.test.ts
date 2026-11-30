// Generated building maps (tools/maps): the ASCII legend, furniture facing, and spec → Tiled map
// round-tripping through the real converter and validator.
import { describe, expect, it } from 'vitest';
import { Tile } from '../../packages/sim/src/types';
import { DECOR_CHARS, facingFor, tileFor } from '../maps/legend';
import { specToTiled, type MapSpec } from '../maps/to-tiled';
import { convertMap } from '../tiled/convert';
import { checkBuilding } from '../tiled/validate';
import { DECOR } from '../../packages/shared/src/decor';

describe('legend', () => {
  it('maps plain tiles, void, and furniture to cover or floor', () => {
    expect(tileFor('.')).toBe(Tile.Floor);
    expect(tileFor('V')).toBe(Tile.VaultWall);
    expect(tileFor(' ')).toBeNull();
    expect(tileFor('C')).toBe(Tile.Cover); // desk with a computer: solid
    expect(tileFor('h')).toBe(Tile.Floor); // office chair: walkable
    expect(tileFor('n')).toBe(Tile.Cover); // the back half of a parked van
    expect(() => tileFor('?')).toThrow('unknown map character');
  });

  it('only names catalog kinds, and solid ones only for cover letters', () => {
    for (const [ch, kind] of Object.entries(DECOR_CHARS)) {
      if (kind === null) continue;
      expect(kind in DECOR, ch).toBe(true);
      expect(tileFor(ch), ch).toBe(DECOR[kind].solid ? Tile.Cover : Tile.Floor);
    }
  });

  it('turns chairs to their table, counters to the front, the rest away from walls', () => {
    const rows = ['#####', '#C..#', '#h.K#', '#..S#', '#####'];
    expect(facingFor(rows, 1, 2)).toBe(180); // chair below a desk faces north
    expect(facingFor(rows, 3, 2)).toBe(0); // counter faces south
    expect(facingFor(rows, 1, 1)).toBe(0); // desk with a wall to the north faces south
    expect(facingFor(rows, 3, 3)).toBe(90); // shelf against the east wall faces west
    expect(facingFor(['.....', '..x..', '.....'], 2, 1)).toBe(0); // nothing behind: south
  });
});

/** Two floors: a street, a door into a room with stairs, and a vault room upstairs. */
const SPEC: MapSpec = {
  id: 'test-map',
  name: 'Test Map',
  version: 1,
  floorNames: ['Ground', 'Upper'],
  floors: [
    ['..........', '.######...', '.#C..^#...', '.#h...d...', '.######...', '..........'],
    ['          ', ' ######   ', ' #VVVv#   ', ' #V.V.#   ', ' #VVV.#   ', ' ######   '],
  ],
  entries: [
    { name: 'Street west', floor: 0, x: 0, y: 0 },
    { name: 'Street east', floor: 0, x: 9, y: 5 },
  ],
  guards: [
    {
      id: 'g1',
      floor: 0,
      route: [
        [3, 3],
        [5, 3],
      ],
    },
  ],
  cameras: [{ name: 'c', floor: 0, x: 1, y: 2, angleMin: 0, angleMax: 90, period: 60 }],
  keycards: [],
  loot: [{ type: 'gold', floor: 1, x: 3, y: 3, inVault: true }],
  vault: { floor: 1, x: 4, y: 3, code: '1-2-3' },
  exits: [
    { name: 'van', type: 'van', floor: 0, x: 8, y: 3 },
    { name: 'van 2', type: 'van', floor: 0, x: 0, y: 5 },
  ],
  police: [{ floor: 0, x: 9, y: 0 }],
  decor: [{ kind: 'traffic_cone', floor: 0, x: 8, y: 0, rot: 0 }],
};

describe('specToTiled', () => {
  it('converts to a building that passes every content rule', () => {
    const map = specToTiled(SPEC);
    const { building, errors } = convertMap(map, [{ tilecount: 11, tiles: [] }], SPEC.id);
    expect(errors).toEqual([]);
    expect(building?.floors[1]?.tiles[0]).toBe(Tile.Wall); // void reads as wall
    expect(building?.floors[0]?.tiles[2 * 10 + 2]).toBe(Tile.Cover);
    expect(building?.decor).toEqual([
      { kind: 'desk_computer', floor: 0, x: 2, y: 2, rot: 0 },
      { kind: 'office_chair', floor: 0, x: 2, y: 3, rot: 180 },
      { kind: 'traffic_cone', floor: 0, x: 8, y: 0, rot: 0 },
    ]);
    expect(building?.guards[0]?.patrol).toEqual([
      [3, 3],
      [5, 3],
    ]);
    expect(building?.unlockDay).toEqual([0, 0]);
    expect(checkBuilding(building as NonNullable<typeof building>)).toEqual([]);
  });

  it('refuses floors of different sizes', () => {
    const bad: MapSpec = { ...SPEC, floors: [SPEC.floors[0] ?? [], ['   ']] };
    expect(() => specToTiled(bad)).toThrow('every floor must be 10×6');
  });
});
