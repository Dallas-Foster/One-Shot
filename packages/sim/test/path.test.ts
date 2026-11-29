import { describe, expect, it } from 'vitest';
import {
  findPath,
  findPathWhere,
  followPath,
  goTo,
  moveToward,
  stepToward,
  type PathMover,
} from '../src/path';
import { OPEN_ROOM, centre, rowsGrid } from './helpers';

const W = 15; // OPEN_ROOM width
const idx = (x: number, y: number, w = W): number => y * w + x;
const open = rowsGrid([OPEN_ROOM.slice()]);

function mover(tx: number, ty: number): PathMover {
  return { floor: 0, x: centre(tx), y: centre(ty), facing: 0, path: [], pathIndex: 0 };
}

describe('findPath', () => {
  it('returns the steps after the start, ending on the goal', () => {
    expect(findPath(open, 0, 2, 2, 5, 2)).toEqual([idx(3, 2), idx(4, 2), idx(5, 2)]);
    expect(findPath(open, 0, 2, 2, 4, 4)).toEqual([idx(3, 3), idx(4, 4)]);
  });

  it('breaks ties by the fixed neighbour order N, E, S, W, NE, SE, SW, NW', () => {
    // (4, 3) is two steps away via E then SE, or SE then E; E is expanded first.
    expect(findPath(open, 0, 2, 2, 4, 3)).toEqual([idx(3, 2), idx(4, 3)]);
    // Via N then NE, or NE then N … N is expanded first.
    expect(findPath(open, 0, 4, 4, 5, 2)).toEqual([idx(4, 3), idx(5, 2)]);
    // Straight west: W beats the diagonals.
    expect(findPath(open, 0, 6, 4, 4, 4)).toEqual([idx(5, 4), idx(4, 4)]);
  });

  it('returns [] for the same tile and null for an unwalkable or unreachable goal', () => {
    expect(findPath(open, 0, 3, 3, 3, 3)).toEqual([]);
    expect(findPath(open, 0, 3, 3, 0, 0)).toBeNull(); // wall
    const split = rowsGrid([['1111111', '1001001', '1111111']]);
    expect(findPath(split, 0, 1, 1, 5, 1)).toBeNull();
    expect(findPath(open, 5, 1, 1, 2, 2)).toBeNull(); // no such floor
  });

  it('does not cut corners on diagonals', () => {
    const g = rowsGrid([['11111', '10011', '10001', '11111']]);
    // (2, 1) → (3, 2): SE would clip the wall at (3, 1), so it goes S then E.
    expect(findPath(g, 0, 2, 1, 3, 2)).toEqual([idx(2, 2, 5), idx(3, 2, 5)]);
  });

  it('passes open doors and stairs but not closed or locked doors or glass', () => {
    for (const [tile, passes] of [
      ['9', true],
      ['6', true],
      ['7', true],
      ['3', false],
      ['4', false],
      ['5', false],
      ['2', false],
      ['8', false],
    ] as const) {
      const g = rowsGrid([['11111', `10${tile}01`, '11111']]);
      const p = findPath(g, 0, 1, 1, 3, 1);
      expect(p === null ? false : p.length === 2, `tile ${tile}`).toBe(passes);
    }
  });
});

describe('findPathWhere', () => {
  it('goes to the nearest goal tile, ties to the one BFS reaches first', () => {
    const goals = (x: number, y: number): boolean =>
      (x === 7 && y === 2) || (x === 2 && y === 6) || (x === 6 && y === 4);
    // From (2, 2): (2, 6) and (6, 4) are both 4 steps; BFS expands E before S, so (6, 4).
    const p = findPathWhere(open, 0, 2, 2, goals);
    expect(p).toHaveLength(4);
    expect(p?.[3]).toBe(idx(6, 4));
    expect(findPathWhere(open, 0, 2, 5, goals)).toEqual([idx(2, 6)]);
  });

  it('returns [] when the start is a goal and null when no goal is reachable', () => {
    expect(findPathWhere(open, 0, 3, 3, (x, y) => x === 3 && y === 3)).toEqual([]);
    expect(findPathWhere(open, 0, 3, 3, () => false)).toBeNull();
    expect(findPathWhere(open, 0, 3, 3, (x, y) => x === 0 && y === 0)).toBeNull(); // wall
  });
});

describe('stepToward and moveToward', () => {
  it('returns the leftover budget after arriving, 0 while still on the way', () => {
    const m = mover(2, 2);
    expect(stepToward(m, centre(2) + 30, centre(2), 100)).toBe(70);
    expect(m.x).toBe(centre(2) + 30);
    expect(stepToward(m, centre(5), centre(2), 100)).toBe(0);
    expect(m.x).toBe(centre(2) + 130);
    expect(stepToward(m, m.x, m.y, 100)).toBe(100); // already there
  });

  it('moveToward reports arrival', () => {
    const m = mover(2, 2);
    expect(moveToward(m, centre(2), centre(2) + 50, 60)).toBe(true);
    expect(m.facing).toBe(90);
    expect(moveToward(m, centre(2), centre(4), 60)).toBe(false);
  });
});

describe('followPath', () => {
  it('walks tile centre to tile centre, carrying leftover speed past nodes', () => {
    const m = mover(2, 2);
    m.path = [idx(3, 2), idx(4, 2)];
    expect(followPath(open, m, 1500)).toBe(0);
    expect(m).toMatchObject({ x: centre(3) + 500, y: centre(2), pathIndex: 1, facing: 0 });
    expect(followPath(open, m, 800)).toBe(300);
    expect(m).toMatchObject({ x: centre(4), pathIndex: 2 });
    expect(followPath(open, m, 100)).toBe(100); // done: nothing to walk
  });
});

describe('goTo', () => {
  it('paths round walls and walks straight inside the goal tile', () => {
    const g = rowsGrid([['1111111', '1001001', '1000001', '1111111']]);
    const m = mover(1, 1);
    let ticks = 0;
    while (!goTo(g, m, centre(5) + 200, centre(1) - 100, 140) && ticks < 200) ticks++;
    expect(m).toMatchObject({ x: centre(5) + 200, y: centre(1) - 100 });
    expect(m.path).toEqual([idx(2, 2, 7), idx(3, 2, 7), idx(4, 2, 7), idx(5, 1, 7)]);
    // About 5,050 units of path at 140 units per tick.
    expect(ticks).toBeGreaterThanOrEqual(35);
    expect(ticks).toBeLessThanOrEqual(37);
  });

  it('keeps its path while the goal stays in the same tile, re-paths when it moves', () => {
    const m = mover(2, 2);
    goTo(open, m, centre(8), centre(2), 100);
    const first = m.path;
    goTo(open, m, centre(8) + 300, centre(2), 100);
    expect(m.path).toBe(first);
    goTo(open, m, centre(8), centre(5), 100);
    expect(m.path).not.toBe(first);
    expect(m.path[m.path.length - 1]).toBe(idx(8, 5));
  });

  it('stands and faces an unreachable goal', () => {
    const g = rowsGrid([['1111111', '1001001', '1111111']]);
    const m = mover(1, 1);
    expect(goTo(g, m, centre(5), centre(1), 140)).toBe(false);
    expect(m).toMatchObject({ x: centre(1), y: centre(1), facing: 0, path: [] });
  });
});
