import { describe, expect, it } from 'vitest';
import {
  GUARD_VISION_HALF_ANGLE_DEG as HALF,
  GUARD_VISION_RANGE_UNITS as RANGE,
} from '../src/constants';
import { cosDeg, sinDeg } from '../src/fixed';
import { blocksSight, canSee, inCone, lineOfSight } from '../src/los';
import { Tile } from '../src/types';
import { centre, rowsGrid } from './helpers';

// Row y has the tile under test at x = 5; lines run from (2, y) to (8, y).
const ROWS = [
  '1111111111',
  '1000000001', // 1: open
  '1000010001', // 2: wall
  '1000020001', // 3: glass
  '1000030001', // 4: closed door
  '1000090001', // 5: open door
  '1000040001', // 6: red door
  '1000050001', // 7: blue door
  '1000080001', // 8: vault wall
  '1000060001', // 9: stairs up
  '1111111111',
];
const G = rowsGrid([ROWS, ROWS]);

describe('blocksSight', () => {
  it('blocks walls, closed doors, vault walls and cover; not glass, floor, open doors or stairs', () => {
    const blocking = [
      Tile.Wall,
      Tile.Door,
      Tile.RedDoor,
      Tile.BlueDoor,
      Tile.VaultWall,
      Tile.Cover,
    ];
    for (let t = 0; t <= 10; t++) {
      expect(blocksSight(t), `tile ${t}`).toBe((blocking as number[]).includes(t));
    }
  });
});

describe('lineOfSight', () => {
  it.each([
    [1, 'open floor', true],
    [2, 'wall', false],
    [3, 'glass', true],
    [4, 'closed door', false],
    [5, 'open door', true],
    [6, 'red door', false],
    [7, 'blue door', false],
    [8, 'vault wall', false],
    [9, 'stairs', true],
  ])('row %i (%s): sees across = %s, both directions', (y, _name, clear) => {
    expect(lineOfSight(G, 0, 2, y, 8, y)).toBe(clear);
    expect(lineOfSight(G, 0, 8, y, 2, y)).toBe(clear);
  });

  it('does not test the endpoints: from a wall tile, onto a wall tile, same tile, neighbours', () => {
    expect(lineOfSight(G, 0, 0, 1, 4, 1)).toBe(true); // viewer inside the outer wall
    expect(lineOfSight(G, 0, 2, 2, 5, 2)).toBe(true); // target is the wall itself
    expect(lineOfSight(G, 0, 3, 3, 3, 3)).toBe(true);
    expect(lineOfSight(G, 0, 4, 2, 5, 2)).toBe(true);
    expect(lineOfSight(G, 0, 4, 2, 6, 2)).toBe(false); // the wall is between
  });

  it('walks Bresenham cells on diagonals and steep lines', () => {
    const g = rowsGrid([['1111111', '1000001', '1010001', '1000001', '1000001', '1111111']]);
    // (1,1) → (4,4) visits (2,2), (3,3): the wall at (2,2) blocks.
    expect(lineOfSight(g, 0, 1, 1, 4, 4)).toBe(false);
    // (1,1) → (5,2) visits (2,1), (3,2), (4,2): passes the wall.
    expect(lineOfSight(g, 0, 1, 1, 5, 2)).toBe(true);
    // (1,1) → (5,3) visits (2,2) on the half-way tie, so the wall blocks.
    expect(lineOfSight(g, 0, 1, 1, 5, 3)).toBe(false);
    // Steep: (2,1) → (2,4) goes through the wall at (2,2).
    expect(lineOfSight(g, 0, 2, 1, 2, 4)).toBe(false);
    expect(lineOfSight(g, 0, 3, 1, 3, 4)).toBe(true);
  });

  it('a locked floor reads as walls', () => {
    const locked = rowsGrid([ROWS, ROWS], 1);
    expect(lineOfSight(locked, 0, 2, 1, 8, 1)).toBe(true);
    expect(lineOfSight(locked, 1, 2, 1, 8, 1)).toBe(false);
  });
});

describe('inCone', () => {
  const at = (deg: number, dist: number): [number, number] => [
    Math.trunc((cosDeg(deg) * dist) / 1000),
    Math.trunc((sinDeg(deg) * dist) / 1000),
  ];

  it('includes 44° and 45°, excludes 46°, for every facing', () => {
    for (let f = 0; f < 360; f++) {
      for (const side of [1, -1]) {
        expect(inCone(...at(f + side * 44, 4000), f, RANGE, HALF), `f=${f} ${side * 44}`).toBe(
          true,
        );
        expect(inCone(...at(f + side * 46, 4000), f, RANGE, HALF), `f=${f} ${side * 46}`).toBe(
          false,
        );
      }
    }
  });

  it('exactly 45° off a cardinal facing is inside (edge inclusive)', () => {
    expect(inCone(2828, 2828, 0, RANGE, HALF)).toBe(true);
    expect(inCone(2828, -2828, 0, RANGE, HALF)).toBe(true);
  });

  it('range is inclusive; beyond range, behind, and sideways are outside; zero is inside', () => {
    expect(inCone(6000, 0, 0, RANGE, HALF)).toBe(true);
    expect(inCone(6001, 0, 0, RANGE, HALF)).toBe(false);
    expect(inCone(0, 6000, 90, RANGE, HALF)).toBe(true);
    expect(inCone(-1000, 0, 0, RANGE, HALF)).toBe(false);
    expect(inCone(0, 1000, 0, RANGE, HALF)).toBe(false);
    expect(inCone(0, 0, 123, RANGE, HALF)).toBe(true);
  });

  it('supports half-angles past 90°', () => {
    expect(inCone(-1000, 1800, 0, RANGE, 120)).toBe(true); // ~119° off
    expect(inCone(-1000, 1000, 0, RANGE, 120)).toBe(false); // 135° off
    expect(inCone(0, 1000, 0, RANGE, 120)).toBe(true); // 90° off
  });
});

describe('canSee', () => {
  const viewer = { floor: 0, x: centre(2), y: centre(1), facing: 0 };

  it('needs the same floor, the cone and a clear line', () => {
    expect(canSee(G, viewer, { floor: 0, x: centre(8), y: centre(1) }, RANGE, HALF)).toBe(true);
    expect(canSee(G, viewer, { floor: 1, x: centre(8), y: centre(1) }, RANGE, HALF)).toBe(false);
    expect(
      canSee(G, { ...viewer, facing: 180 }, { floor: 0, x: centre(8), y: centre(1) }, RANGE, HALF),
    ).toBe(false);
  });

  it('is blocked by a wall but not by glass', () => {
    const behindWall = { floor: 0, x: centre(8), y: centre(2) };
    const behindGlass = { floor: 0, x: centre(8), y: centre(3) };
    expect(canSee(G, { ...viewer, y: centre(2) }, behindWall, RANGE, HALF)).toBe(false);
    expect(canSee(G, { ...viewer, y: centre(3) }, behindGlass, RANGE, HALF)).toBe(true);
  });
});
