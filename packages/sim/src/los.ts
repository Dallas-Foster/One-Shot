// Line of sight and view cones (docs/spec-sim.md, Line of sight and Guard vision).
// Sight lines are Bresenham over tiles. Walls, closed doors (plain, red, blue) and vault walls
// block; glass, floor, open doors and stairs do not. Smoke blocking arrives with gadgets (T08).
// Cones are exact integer maths: dot products against the COS/SIN tables, compared squared so no
// square root is needed. Used by guards now and cameras later.
import { tileAt, toTile, type Grid } from './building';
import { cosDeg, dot, sinDeg } from './fixed';
import { Tile } from './types';

/** True for tile codes that stop a sight line. */
export function blocksSight(tile: number): boolean {
  return (
    tile === Tile.Wall ||
    tile === Tile.Door ||
    tile === Tile.RedDoor ||
    tile === Tile.BlueDoor ||
    tile === Tile.VaultWall
  );
}

/**
 * True if nothing blocks the Bresenham line between two tiles on one floor. Only the tiles strictly
 * between the endpoints are tested, so a viewer mounted on a wall tile (a camera) can still see out,
 * and a target standing in a doorway is still visible. The line is always walked from (x0, y0).
 */
export function lineOfSight(
  g: Grid,
  floor: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  while (x !== x1 || y !== y1) {
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
    if (x === x1 && y === y1) return true;
    if (blocksSight(tileAt(g, floor, x, y))) return false;
  }
  return true;
}

/**
 * True if the offset (dx, dy) in units lies within `range` units and within `halfAngle` degrees of
 * `facing`. Both edges are inclusive. A zero offset counts as inside.
 * Test: dot(offset, (COS, SIN)[facing]) ≥ |offset| × COS[halfAngle], squared to avoid isqrt.
 */
export function inCone(
  dx: number,
  dy: number,
  facing: number,
  range: number,
  halfAngle: number,
): boolean {
  const d2 = dx * dx + dy * dy;
  if (d2 > range * range) return false;
  const along = dot(dx, dy, cosDeg(facing), sinDeg(facing)); // |offset| × cos(angle) × 1000
  const c = cosDeg(halfAngle);
  const lhs = along * along;
  const rhs = d2 * c * c;
  if (c >= 0) return along >= 0 && lhs >= rhs;
  return along >= 0 || lhs <= rhs; // half-angle past 90°: only a cone behind is excluded
}

/** Someone who looks: a position in units and a facing in degrees. */
export type Viewer = { floor: number; x: number; y: number; facing: number };
/** Someone who can be seen: a position in units. */
export type Target = { floor: number; x: number; y: number };

/** Same floor, inside the cone, and an unblocked sight line between their tiles. */
export function canSee(g: Grid, v: Viewer, t: Target, range: number, halfAngle: number): boolean {
  if (v.floor !== t.floor) return false;
  if (!inCone(t.x - v.x, t.y - v.y, v.facing, range, halfAngle)) return false;
  return lineOfSight(g, v.floor, toTile(v.x), toTile(v.y), toTile(t.x), toTile(t.y));
}
