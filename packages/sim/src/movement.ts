// Player movement (docs/spec-sim.md, Movement and Carry weight): 8 directions, walk/sneak/run
// speeds slowed by carried loot, diagonal × DIAGONAL_NUM / DIAGONAL_DEN per axis, circle-vs-tile
// collision resolved X then Y, stairs that move the player to the same (x, y) on the adjacent floor.
import { axisGap, circleFits, isSolid, tileAt, toTile, type Grid } from './building';
import {
  CARRY_MIN_SPEED_PCT,
  CARRY_SLOW_PCT_PER_HALF_UNIT,
  DIAGONAL_DEN,
  DIAGONAL_NUM,
  PLAYER_RADIUS_UNITS,
  RUN_SPEED_UNITS,
  SNEAK_SPEED_UNITS,
  SUB,
  WALK_SPEED_UNITS,
} from './constants';
import { isqrt } from './fixed';
import { Gait, Tile, type GaitCode, type PlayerState } from './types';

/** Unit step per axis for each Dir code (index 0 = none). North is −y. */
export const DIR_DX: readonly number[] = [0, 0, 1, 1, 1, 0, -1, -1, -1];
export const DIR_DY: readonly number[] = [0, -1, -1, 0, 1, 1, 1, 0, -1];
/** Facing in degrees for each Dir code (0 = east, 90 = south). Index 0 is unused. */
export const DIR_FACING: readonly number[] = [0, 270, 315, 0, 45, 90, 135, 180, 225];

/** The movement part of one tick's input. */
export type MoveInput = { dir: number; sneak: boolean; run: boolean };

/** The player fields movement reads and writes. PlayerState satisfies it. */
export type Mover = Pick<PlayerState, 'floor' | 'x' | 'y' | 'facing' | 'gait' | 'carryHalfUnits'>;

/** A direction outside 1–8 counts as no movement. */
function validDir(dir: number): boolean {
  return Number.isInteger(dir) && dir >= 1 && dir <= 8;
}

/** Gait the input asks for. Sneak wins over run; no direction means still. */
export function gaitFor(input: MoveInput): GaitCode {
  if (!validDir(input.dir)) return Gait.Still;
  if (input.sneak) return Gait.Sneak;
  if (input.run) return Gait.Run;
  return Gait.Walk;
}

/** Straight-line speed in units per tick for a gait. */
export function gaitSpeed(gait: GaitCode): number {
  switch (gait) {
    case Gait.Sneak:
      return SNEAK_SPEED_UNITS;
    case Gait.Walk:
      return WALK_SPEED_UNITS;
    case Gait.Run:
      return RUN_SPEED_UNITS;
    default:
      return 0;
  }
}

/** Percent of full speed left when carrying halfUnits: 100 − 4 × halfUnits, never below 40. */
export function carrySpeedPct(halfUnits: number): number {
  return Math.max(CARRY_MIN_SPEED_PCT, 100 - CARRY_SLOW_PCT_PER_HALF_UNIT * halfUnits);
}

/** A straight-line speed slowed by carried loot (truncated). */
export function carrySpeed(speed: number, halfUnits: number): number {
  return Math.trunc((speed * carrySpeedPct(halfUnits)) / 100);
}

/** Per-axis displacement for a direction and speed: full on straights, × 707/1000 on diagonals. */
export function stepDelta(dir: number, speed: number): { dx: number; dy: number } {
  if (!validDir(dir)) return { dx: 0, dy: 0 };
  const sx = DIR_DX[dir] ?? 0;
  const sy = DIR_DY[dir] ?? 0;
  const axis = sx !== 0 && sy !== 0 ? Math.trunc((speed * DIAGONAL_NUM) / DIAGONAL_DEN) : speed;
  return { dx: sx * axis, dy: sy * axis };
}

/**
 * Advance the player one tick. Mutates p (position, facing, gait, floor).
 * Returns the floor change: +1 up the stairs, −1 down, 0 otherwise.
 */
export function movePlayer(g: Grid, p: Mover, input: MoveInput): number {
  const gait = gaitFor(input);
  if (gait === Gait.Still) {
    p.gait = Gait.Still;
    return 0;
  }
  p.facing = DIR_FACING[input.dir] ?? p.facing;

  const { dx, dy } = stepDelta(input.dir, carrySpeed(gaitSpeed(gait), p.carryHalfUnits));
  const r = PLAYER_RADIUS_UNITS;
  const oldTx = toTile(p.x);
  const oldTy = toTile(p.y);
  const nx = sweepAxis(g, p.floor, p.x, p.y, dx, r, true);
  const ny = sweepAxis(g, p.floor, nx, p.y, dy, r, false);
  p.gait = nx === p.x && ny === p.y ? Gait.Still : gait;
  p.x = nx;
  p.y = ny;

  const tx = toTile(nx);
  const ty = toTile(ny);
  if (tx === oldTx && ty === oldTy) return 0; // stairs trigger on entering the tile only
  return takeStairs(g, p, tileAt(g, p.floor, tx, ty));
}

/**
 * If the player just stepped onto stairs, move them to the same (x, y) on the adjacent floor,
 * provided they fit there. A locked floor is all walls, so stairs into it do nothing.
 */
function takeStairs(g: Grid, p: Mover, tile: number): number {
  let delta = 0;
  if (tile === Tile.StairsUp) delta = 1;
  else if (tile === Tile.StairsDown) delta = -1;
  if (delta === 0) return 0;
  const dest = p.floor + delta;
  if (!circleFits(g, dest, p.x, p.y, PLAYER_RADIUS_UNITS)) return 0;
  p.floor = dest;
  return delta;
}

/**
 * Move a circle of radius r along one axis by d units, stopping where it would first overlap a
 * solid tile. alongX picks the axis; (x, y) is the current centre, which must not overlap anything.
 * Corners are round: the clearance to a tile edge is ceil(√(r² − gap²)) for the perpendicular gap.
 * Returns the new coordinate on the moving axis.
 */
export function sweepAxis(
  g: Grid,
  floor: number,
  x: number,
  y: number,
  d: number,
  r: number,
  alongX: boolean,
): number {
  if (d === 0) return alongX ? x : y;
  const pos = alongX ? x : y; // coordinate on the moving axis
  const cross = alongX ? y : x; // coordinate on the other axis
  const r2 = r * r;
  let target = pos + d;
  const crossLo = toTile(cross - r);
  const crossHi = toTile(cross + r);
  const lo = d > 0 ? toTile(pos) : toTile(target - r);
  const hi = d > 0 ? toTile(target + r) : toTile(pos);

  for (let t = lo; t <= hi; t++) {
    for (let c = crossLo; c <= crossHi; c++) {
      const tile = alongX ? tileAt(g, floor, t, c) : tileAt(g, floor, c, t);
      if (!isSolid(tile)) continue;
      const gap = axisGap(cross, c);
      if (gap >= r) continue; // the circle passes beside this tile
      const clear = clearance(r2, gap);
      if (d > 0) {
        const edge = t * SUB; // near edge of a tile ahead
        if (edge >= pos && edge - clear < target) target = edge - clear;
      } else {
        const edge = t * SUB + SUB;
        if (edge <= pos && edge + clear > target) target = edge + clear;
      }
    }
  }
  // Never push backwards, even if the start overlapped something.
  return d > 0 ? Math.max(target, pos) : Math.min(target, pos);
}

/** Smallest integer c with c² + gap² ≥ r², i.e. ceil(√(r² − gap²)). */
function clearance(r2: number, gap: number): number {
  const s = r2 - gap * gap;
  const c = isqrt(s);
  return c * c < s ? c + 1 : c;
}
