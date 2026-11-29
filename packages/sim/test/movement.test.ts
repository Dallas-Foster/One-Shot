import { describe, expect, it } from 'vitest';
import { circleFits, createGrid, type Grid } from '../src/building';
import {
  PLAYER_RADIUS_UNITS,
  RUN_SPEED_UNITS,
  SNEAK_SPEED_UNITS,
  WALK_SPEED_UNITS,
} from '../src/constants';
import { cosDeg, sign, sinDeg } from '../src/fixed';
import {
  DIR_DX,
  DIR_DY,
  DIR_FACING,
  gaitFor,
  gaitSpeed,
  movePlayer,
  stepDelta,
  type MoveInput,
  type Mover,
} from '../src/movement';
import { createRng, nextInt } from '../src/rng';
import { Dir, Gait, Tile } from '../src/types';
import { centre, rowsGrid, tinyBuilding } from './helpers';

const R = PLAYER_RADIUS_UNITS;
const walk = (dir: number): MoveInput => ({ dir, sneak: false, run: false });

function mover(floor: number, x: number, y: number): Mover {
  return { floor, x, y, facing: 0, gait: Gait.Still, carryHalfUnits: 0 };
}

/** Apply the same input n times; returns the floor changes in order (non-zero only). */
function hold(g: Grid, p: Mover, input: MoveInput, n: number): number[] {
  const changes: number[] = [];
  for (let i = 0; i < n; i++) {
    const d = movePlayer(g, p, input);
    if (d !== 0) changes.push(d);
  }
  return changes;
}

const OPEN = rowsGrid([
  ['111111111', ...Array.from({ length: 7 }, () => '100000001'), '111111111'],
]);

describe('speeds and directions', () => {
  it('direction tables agree with the facing angles', () => {
    for (let d = 1; d <= 8; d++) {
      const f = DIR_FACING[d] ?? -1;
      expect(sign(cosDeg(f))).toBe(DIR_DX[d]);
      expect(sign(sinDeg(f))).toBe(DIR_DY[d]);
    }
  });

  it('gait: none without a direction, sneak beats run, walk by default', () => {
    expect(gaitFor({ dir: Dir.None, sneak: true, run: true })).toBe(Gait.Still);
    expect(gaitFor({ dir: 9, sneak: false, run: false })).toBe(Gait.Still);
    expect(gaitFor({ dir: Dir.E, sneak: true, run: true })).toBe(Gait.Sneak);
    expect(gaitFor({ dir: Dir.E, sneak: false, run: true })).toBe(Gait.Run);
    expect(gaitFor(walk(Dir.E))).toBe(Gait.Walk);
    expect([Gait.Still, Gait.Sneak, Gait.Walk, Gait.Run].map(gaitSpeed)).toEqual([
      0,
      SNEAK_SPEED_UNITS,
      WALK_SPEED_UNITS,
      RUN_SPEED_UNITS,
    ]);
  });

  it('straight moves cover the full speed per tick', () => {
    expect(stepDelta(Dir.N, 100)).toEqual({ dx: 0, dy: -100 });
    expect(stepDelta(Dir.E, 167)).toEqual({ dx: 167, dy: 0 });
    expect(stepDelta(Dir.S, 50)).toEqual({ dx: 0, dy: 50 });
    expect(stepDelta(Dir.W, 100)).toEqual({ dx: -100, dy: 0 });
  });

  it('diagonal moves cover speed × 707 / 1000 on each axis, truncated', () => {
    expect(stepDelta(Dir.NE, WALK_SPEED_UNITS)).toEqual({ dx: 70, dy: -70 });
    expect(stepDelta(Dir.SE, SNEAK_SPEED_UNITS)).toEqual({ dx: 35, dy: 35 });
    expect(stepDelta(Dir.SW, RUN_SPEED_UNITS)).toEqual({ dx: -118, dy: 118 });
    expect(stepDelta(Dir.NW, WALK_SPEED_UNITS)).toEqual({ dx: -70, dy: -70 });
    // Diagonal distance squared stays within 2% of straight: 70² + 70² = 9 800 vs 100².
    const { dx, dy } = stepDelta(Dir.NE, WALK_SPEED_UNITS);
    expect(dx * dx + dy * dy).toBeGreaterThanOrEqual(9_800);
  });

  it('moves the player in open space and sets facing and gait', () => {
    const cases: [MoveInput, number, number, number, number][] = [
      [walk(Dir.E), 100, 0, 0, Gait.Walk],
      [{ dir: Dir.N, sneak: true, run: false }, 0, -50, 270, Gait.Sneak],
      [{ dir: Dir.W, sneak: false, run: true }, -167, 0, 180, Gait.Run],
      [walk(Dir.SE), 70, 70, 45, Gait.Walk],
      [{ dir: Dir.NW, sneak: false, run: true }, -118, -118, 225, Gait.Run],
      [{ dir: Dir.SW, sneak: true, run: true }, -35, 35, 135, Gait.Sneak],
    ];
    for (const [input, dx, dy, facing, gait] of cases) {
      const p = mover(0, centre(4), centre(4));
      expect(movePlayer(OPEN, p, input)).toBe(0);
      expect(p).toEqual({ floor: 0, x: 4500 + dx, y: 4500 + dy, facing, gait, carryHalfUnits: 0 });
    }
  });

  it('no direction (or an out-of-range one) leaves the player still, keeping facing', () => {
    for (const dir of [Dir.None, 9, 15, -1]) {
      const p = { ...mover(0, 4500, 4500), facing: 90, gait: Gait.Run };
      movePlayer(OPEN, p, { dir, sneak: false, run: true });
      expect(p).toEqual({
        floor: 0,
        x: 4500,
        y: 4500,
        facing: 90,
        gait: Gait.Still,
        carryHalfUnits: 0,
      });
    }
  });
});

describe('walls and doors', () => {
  const tiny = (): Grid & { tiles: number[][] } => createGrid(tinyBuilding(), 2);

  it('a wall stops the player with the circle touching it', () => {
    const g = tiny();
    const p = mover(0, centre(3), centre(1));
    hold(g, p, walk(Dir.E), 30);
    expect(p.x).toBe(5000 - R);
    expect(p.gait).toBe(Gait.Still); // pushing into a wall makes no footsteps
    hold(g, p, walk(Dir.N), 30);
    expect(p.y).toBe(1000 + R);
    expect(p.facing).toBe(270);
  });

  it('a closed door blocks; the same door opened lets the player through', () => {
    const g = tiny();
    const p = mover(0, centre(3), centre(3));
    hold(g, p, walk(Dir.E), 30);
    expect(p.x).toBe(5000 - R);
    g.tiles[0]![3 * 12 + 5] = Tile.OpenDoor;
    hold(g, p, walk(Dir.E), 20);
    expect(p.x).toBe(5000 - R + 20 * WALK_SPEED_UNITS); // through the doorway into the next room
  });

  it('glass, locked doors and vault walls block', () => {
    const g = tiny();
    const glass = mover(0, centre(6), centre(4));
    hold(g, glass, walk(Dir.S), 30);
    expect(glass.y).toBe(5000 - R);
    const red = mover(1, centre(7), centre(2));
    hold(g, red, walk(Dir.E), 30);
    expect(red.x).toBe(8000 - R);
    const blue = mover(1, centre(2), centre(4));
    hold(g, blue, walk(Dir.S), 30);
    expect(blue.y).toBe(5000 - R);
    const vault = mover(1, centre(3), centre(2));
    hold(g, vault, walk(Dir.E), 30);
    expect(vault.x).toBe(4000 - R);
  });

  it('slides along a wall at the diagonal axis speed', () => {
    const g = tiny();
    const p = mover(0, centre(2), 1000 + R);
    hold(g, p, walk(Dir.NE), 10);
    expect(p).toEqual({
      floor: 0,
      x: 2500 + 700,
      y: 1000 + R,
      facing: 315,
      gait: Gait.Walk,
      carryHalfUnits: 0,
    });
    const q = mover(0, 5000 - R, centre(2));
    hold(g, q, walk(Dir.SE), 5);
    expect(q).toEqual({
      floor: 0,
      x: 5000 - R,
      y: 2500 + 350,
      facing: 45,
      gait: Gait.Walk,
      carryHalfUnits: 0,
    });
  });

  it('stops in an inside corner touching both walls', () => {
    const g = tiny();
    const p = mover(0, centre(1), centre(1));
    hold(g, p, walk(Dir.NW), 10);
    expect(p).toEqual({
      floor: 0,
      x: 1000 + R,
      y: 1000 + R,
      facing: 225,
      gait: Gait.Still,
      carryHalfUnits: 0,
    });
  });

  it('rests against an outside corner closer than a square collider would allow', () => {
    // Single wall tile (2,5) on floor 0; its top-left corner is at (2000, 5000).
    const g = tiny();
    const p = mover(0, centre(1), centre(4));
    hold(g, p, walk(Dir.SE), 20);
    expect(p).toEqual({
      floor: 0,
      x: 1796,
      y: 4780,
      facing: 45,
      gait: Gait.Still,
      carryHalfUnits: 0,
    });
    const gx = 2000 - p.x;
    const gy = 5000 - p.y;
    expect(gx * gx + gy * gy).toBeGreaterThanOrEqual(R * R);
    expect(p.x).toBeGreaterThan(2000 - R);
    expect(p.y).toBeGreaterThan(5000 - R);
  });

  it('cannot squeeze between two walls that meet only at a corner', () => {
    const g = rowsGrid([['111111', '100001', '101001', '100101', '100001', '111111']]);
    const p = mover(0, centre(2), centre(3));
    hold(g, p, walk(Dir.NE), 50);
    expect(p).toEqual({
      floor: 0,
      x: 3000 - R,
      y: 3000 + R,
      facing: 315,
      gait: Gait.Still,
      carryHalfUnits: 0,
    });
  });

  it('never overlaps a solid tile over a long random walk', () => {
    const g = tiny();
    g.tiles[0]![3 * 12 + 5] = Tile.OpenDoor; // let the walk reach the stairs room
    const rng = createRng(1234);
    const p = mover(0, centre(1), centre(1));
    let floors = 0;
    for (let i = 0; i < 20_000; i++) {
      const input = {
        dir: nextInt(rng, 9),
        sneak: nextInt(rng, 4) === 0,
        run: nextInt(rng, 2) === 0,
      };
      const ticks = 1 + nextInt(rng, 20);
      for (let j = 0; j < ticks; j++) floors += Math.abs(movePlayer(g, p, input));
      expect(circleFits(g, p.floor, p.x, p.y, R)).toBe(true);
    }
    expect(floors).toBeGreaterThan(0); // the walk did use the stairs
  });
});

describe('stairs and locked floors', () => {
  it('stepping onto stairs up moves the player to the same x, y on the next floor', () => {
    const g = createGrid(tinyBuilding(), 2);
    const p = mover(0, centre(8), centre(5));
    expect(hold(g, p, walk(Dir.E), 14)).toEqual([]);
    expect(p).toMatchObject({ floor: 0, x: 9900 });
    expect(movePlayer(g, p, walk(Dir.E))).toBe(1);
    expect(p).toMatchObject({ floor: 1, x: 10_000, y: 5500 });
  });

  it('arriving on stairs down does not bounce back; stepping off and on again goes down', () => {
    const g = createGrid(tinyBuilding(), 2);
    const p = mover(0, centre(8), centre(5));
    expect(hold(g, p, walk(Dir.E), 30)).toEqual([1]);
    expect(p).toMatchObject({ floor: 1, x: 11_000 - R }); // kept walking on floor 1
    expect(hold(g, p, walk(Dir.W), 8)).toEqual([]); // 10 700 → 9 900, off the stairs
    expect(p).toMatchObject({ floor: 1, x: 9900 });
    expect(movePlayer(g, p, walk(Dir.E))).toBe(-1);
    expect(p).toMatchObject({ floor: 0, x: 10_000, y: 5500 });
    expect(hold(g, p, walk(Dir.E), 10)).toEqual([]); // standing on stairs up again: no bounce
  });

  it('stairs into a locked floor do nothing; the player just walks over them', () => {
    const g = createGrid(tinyBuilding(), 1);
    const p = mover(0, centre(8), centre(5));
    expect(hold(g, p, walk(Dir.E), 30)).toEqual([]);
    expect(p).toMatchObject({ floor: 0, x: 11_000 - R, y: 5500 });
  });

  it('stairs do nothing if the player would not fit on arrival', () => {
    const g = createGrid(tinyBuilding(), 2);
    g.tiles[1]![5 * 12 + 9] = Tile.Wall; // floor 1, west of the stairs down
    const p = mover(0, centre(8), centre(5));
    expect(hold(g, p, walk(Dir.E), 30)).toEqual([]);
    expect(p.floor).toBe(0);
  });
});
