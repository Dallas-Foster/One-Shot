// Guard pathing (docs/spec-sim.md, Determinism rule 4 and Guard states).
// BFS over one floor's tiles visiting neighbours in the fixed order N, E, S, W, NE, SE, SW, NW.
// Guards walk on floor, open doors and stairs; walls, glass, closed or locked doors and vault walls
// stop them. A diagonal step needs both orthogonal neighbours open, so guards never cut corners.
// Paths are tile indices (y × width + x) on the guard's floor, excluding the start tile.
import { isSolid, tileAt, toTile, type Grid } from './building';
import { angleOf, isqrt } from './fixed';
import { tileCentre } from './run';
import type { GuardState } from './types';

/** Neighbour offsets in the fixed BFS order: N, E, S, W, NE, SE, SW, NW. */
export const NEIGHBOUR_DX: readonly number[] = [0, 1, 0, -1, 1, 1, -1, -1];
export const NEIGHBOUR_DY: readonly number[] = [-1, 0, 1, 0, -1, 1, 1, -1];

/** Something that moves along a path: a guard or a police unit. */
export type PathMover = Pick<GuardState, 'floor' | 'x' | 'y' | 'facing' | 'path' | 'pathIndex'>;

function floorWidth(g: Grid, floor: number): number {
  return g.building.floors[floor]?.width ?? 0;
}

function walkable(g: Grid, floor: number, x: number, y: number): boolean {
  return !isSolid(tileAt(g, floor, x, y));
}

/**
 * Shortest path in steps from tile (sx, sy) to (gx, gy) on one floor. Returns the tile indices
 * after the start, ending with the goal; [] if start and goal are the same tile; null if the goal
 * is unreachable or not walkable. Ties go to the neighbour visited first in the fixed order.
 */
export function findPath(
  g: Grid,
  floor: number,
  sx: number,
  sy: number,
  gx: number,
  gy: number,
): number[] | null {
  if (!walkable(g, floor, gx, gy)) return null;
  return findPathWhere(g, floor, sx, sy, (x, y) => x === gx && y === gy);
}

/**
 * Shortest path from tile (sx, sy) to the nearest tile on the floor where isGoal(x, y) is true,
 * in BFS order (so ties go to the neighbour visited first). Same result shape as findPath; the
 * start tile counts as a goal. Goals must be walkable to be reached, except the start.
 */
export function findPathWhere(
  g: Grid,
  floor: number,
  sx: number,
  sy: number,
  isGoal: (x: number, y: number) => boolean,
): number[] | null {
  const f = g.building.floors[floor];
  if (f === undefined) return null;
  if (isGoal(sx, sy)) return [];
  if (sx < 0 || sy < 0 || sx >= f.width || sy >= f.height) return null;

  const w = f.width;
  const prev = new Int32Array(w * f.height).fill(-1);
  const start = sy * w + sx;
  let goal = -1;
  prev[start] = start;
  const queue: number[] = [start];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head] ?? 0;
    const cx = cur % w;
    const cy = Math.trunc(cur / w);
    if (cur !== start && isGoal(cx, cy)) {
      goal = cur;
      break;
    }
    for (let k = 0; k < NEIGHBOUR_DX.length; k++) {
      const dx = NEIGHBOUR_DX[k] ?? 0;
      const dy = NEIGHBOUR_DY[k] ?? 0;
      const nx = cx + dx;
      const ny = cy + dy;
      if (!walkable(g, floor, nx, ny)) continue;
      if (dx !== 0 && dy !== 0) {
        if (!walkable(g, floor, cx + dx, cy) || !walkable(g, floor, cx, cy + dy)) continue;
      }
      const n = ny * w + nx;
      if (prev[n] !== -1) continue;
      prev[n] = cur;
      queue.push(n);
    }
  }
  if (goal < 0) return null;

  const path: number[] = [];
  for (let n = goal; n !== start; n = prev[n] ?? start) path.push(n);
  return path.reverse();
}

/**
 * Move up to `budget` units straight toward (tx, ty), facing the direction of travel. Snaps onto
 * the target when it is within reach. Returns the budget left over (0 unless it arrived).
 */
export function stepToward(m: PathMover, tx: number, ty: number, budget: number): number {
  const dx = tx - m.x;
  const dy = ty - m.y;
  if (dx === 0 && dy === 0) return budget;
  if (budget <= 0) return 0;
  m.facing = angleOf(dx, dy);
  const d2 = dx * dx + dy * dy;
  if (d2 <= budget * budget) {
    m.x = tx;
    m.y = ty;
    return budget - Math.max(1, isqrt(d2));
  }
  const len = isqrt(d2); // ≥ budget, so each axis step is at most budget
  m.x += Math.trunc((dx * budget) / len);
  m.y += Math.trunc((dy * budget) / len);
  return 0;
}

/**
 * Move up to `speed` units straight toward (tx, ty), facing the direction of travel.
 * Returns true if the mover is now on the target.
 */
export function moveToward(m: PathMover, tx: number, ty: number, speed: number): boolean {
  stepToward(m, tx, ty, speed);
  return m.x === tx && m.y === ty;
}

/** True when the mover has walked its whole path. */
export function pathDone(m: PathMover): boolean {
  return m.pathIndex >= m.path.length;
}

/**
 * Walk the stored path for one tick: tile centre to tile centre, carrying leftover speed past
 * each node. Returns the budget left once the path is done (0 if still walking).
 */
export function followPath(g: Grid, m: PathMover, speed: number): number {
  const w = floorWidth(g, m.floor);
  let budget = speed;
  while (budget > 0 && !pathDone(m) && w > 0) {
    const node = m.path[m.pathIndex] ?? 0;
    const tx = tileCentre(node % w);
    const ty = tileCentre(Math.trunc(node / w));
    budget = stepToward(m, tx, ty, budget);
    if (m.x === tx && m.y === ty) m.pathIndex += 1;
  }
  return pathDone(m) ? budget : 0;
}

/** Replace the stored path with a BFS path from the mover's tile to (tx, ty) tile; [] if none. */
export function setPathTo(g: Grid, m: PathMover, tx: number, ty: number): boolean {
  const p = findPath(g, m.floor, toTile(m.x), toTile(m.y), tx, ty);
  m.path = p ?? [];
  m.pathIndex = 0;
  return p !== null;
}

/**
 * One tick toward a goal in units, re-pathing only when the goal tile changes. Inside the goal
 * tile (or once the path ends there) it walks straight to the goal point.
 * Returns true if the mover is on the goal point.
 */
export function goTo(g: Grid, m: PathMover, gx: number, gy: number, speed: number): boolean {
  const tx = toTile(gx);
  const ty = toTile(gy);
  const w = floorWidth(g, m.floor);
  const goalNode = ty * w + tx;
  const onGoalTile = toTile(m.x) === tx && toTile(m.y) === ty;
  let budget = speed;
  if (!onGoalTile) {
    if (m.path[m.path.length - 1] !== goalNode || pathDone(m)) {
      if (!setPathTo(g, m, tx, ty)) {
        m.facing = angleOf(gx - m.x, gy - m.y); // unreachable: stand and face it
        return false;
      }
    }
    budget = followPath(g, m, speed);
  }
  if (budget > 0 && toTile(m.x) === tx && toTile(m.y) === ty) stepToward(m, gx, gy, budget);
  return m.x === gx && m.y === gy;
}
