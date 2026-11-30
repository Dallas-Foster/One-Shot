// Building grid: validation, tile lookup and solidity (docs/spec-sim.md, Building format).
// Tile coordinates are whole tiles; positions are sub-tile units (1 tile = SUB).
import { SUB } from './constants';
import { Tile, type Building, type TimedTileEffect } from './types';

/**
 * What the grid helpers read. RunState satisfies this shape, so the sim passes it directly;
 * tests build one with createGrid.
 */
export type Grid = {
  building: Building;
  tiles: readonly (readonly number[])[]; // per-floor mutable copy of Floor.tiles
  opts: { unlockedFloors: number }; // floors with index < unlockedFloors are open
  smoke?: readonly TimedTileEffect[]; // active smoke clouds; they block line of sight
};

/** Largest floor side: gadget targets pack tile x and y into 8 bits each. */
export const MAX_FLOOR_SIDE = 256;
/** True for tile codes building JSON may contain (OpenDoor exists only at runtime). */
export function isJsonTile(t: number): boolean {
  return isInt(t) && ((t >= Tile.Floor && t <= Tile.VaultWall) || t === Tile.Cover);
}
const DECOR_ROTS: readonly number[] = [0, 90, 180, 270];
/** unlockDay values: 0 = Mon, 1 = Tue, 2 = Wed. */
const MAX_UNLOCK_DAY = 2;
const CODE_MAX = 99; // LOCK_CODE_NUMBERS − 1

/** Per-floor copies of the building's tiles, for doors opening and glass being cut. */
export function copyTiles(b: Building): number[][] {
  return b.floors.map((f) => f.tiles.slice());
}

export function createGrid(b: Building, unlockedFloors: number): Grid & { tiles: number[][] } {
  return { building: b, tiles: copyTiles(b), opts: { unlockedFloors } };
}

export function isFloorUnlocked(g: Grid, floor: number): boolean {
  return floor >= 0 && floor < g.opts.unlockedFloors && floor < g.building.floors.length;
}

/** Tile code at a tile coordinate. Out of bounds, missing and locked floors read as Wall. */
export function tileAt(g: Grid, floor: number, tx: number, ty: number): number {
  if (!isFloorUnlocked(g, floor)) return Tile.Wall;
  const f = g.building.floors[floor];
  const tiles = g.tiles[floor];
  if (f === undefined || tiles === undefined) return Tile.Wall;
  if (tx < 0 || ty < 0 || tx >= f.width || ty >= f.height) return Tile.Wall;
  return tiles[ty * f.width + tx] ?? Tile.Wall;
}

/** True for tiles the player cannot enter: walls, glass, closed or locked doors, vault walls. */
export function isSolid(tile: number): boolean {
  return !(
    tile === Tile.Floor ||
    tile === Tile.OpenDoor ||
    tile === Tile.StairsUp ||
    tile === Tile.StairsDown
  );
}

/** Floor division for integers (Math.trunc rounds toward zero, which is wrong below 0). */
export function floorDiv(a: number, b: number): number {
  const q = Math.trunc(a / b);
  return q * b > a ? q - 1 : q;
}

/** Tile coordinate containing a unit coordinate. */
export function toTile(units: number): number {
  return floorDiv(units, SUB);
}

/** True if a circle at (x, y) with radius r overlaps no solid tile. Touching is allowed. */
export function circleFits(g: Grid, floor: number, x: number, y: number, r: number): boolean {
  const r2 = r * r;
  for (let ty = toTile(y - r); ty <= toTile(y + r); ty++) {
    for (let tx = toTile(x - r); tx <= toTile(x + r); tx++) {
      if (!isSolid(tileAt(g, floor, tx, ty))) continue;
      const ex = axisGap(x, tx);
      const ey = axisGap(y, ty);
      if (ex * ex + ey * ey < r2) return false;
    }
  }
  return true;
}

/** Distance from unit coordinate v to the span of tile t on the same axis (0 if inside). */
export function axisGap(v: number, t: number): number {
  const lo = t * SUB;
  const hi = lo + SUB;
  if (v < lo) return lo - v;
  if (v > hi) return v - hi;
  return 0;
}

// ── Validation ───────────────────────────────────────────────────────────────

/**
 * Checks what the type system cannot: sizes, tile codes, coordinates in range, stairs pairing.
 * Returns human-readable problems; an empty list means the building is valid.
 * Shape checking of untrusted JSON belongs to the zod schemas in packages/shared.
 */
export function validateBuilding(b: Building): string[] {
  const errors: string[] = [];
  const err = (msg: string): void => {
    errors.push(msg);
  };

  if (b.id.length === 0) err('id is empty');
  if (!isInt(b.version) || b.version < 1)
    err(`version must be a positive integer, got ${b.version}`);
  if (b.floors.length === 0) err('building has no floors');
  if (b.unlockDay.length !== b.floors.length) {
    err(`unlockDay has ${b.unlockDay.length} entries for ${b.floors.length} floors`);
  }
  b.unlockDay.forEach((d, i) => {
    if (!isInt(d) || d < 0 || d > MAX_UNLOCK_DAY) err(`unlockDay[${i}] must be 0–2, got ${d}`);
  });

  const beforeFloors = errors.length;
  b.floors.forEach((f, fi) => {
    if (!isInt(f.width) || !isInt(f.height) || f.width < 1 || f.height < 1) {
      err(`floor ${fi}: size ${f.width}×${f.height} is not positive integers`);
      return;
    }
    if (f.width > MAX_FLOOR_SIDE || f.height > MAX_FLOOR_SIDE) {
      err(`floor ${fi}: size ${f.width}×${f.height} exceeds ${MAX_FLOOR_SIDE}`);
    }
    if (f.tiles.length !== f.width * f.height) {
      err(`floor ${fi}: ${f.tiles.length} tiles for ${f.width}×${f.height}`);
      return;
    }
    f.tiles.forEach((t, i) => {
      if (!isJsonTile(t)) {
        err(`floor ${fi}: tile (${i % f.width}, ${Math.trunc(i / f.width)}) has bad code ${t}`);
      }
    });
  });
  if (errors.length > beforeFloors) return errors; // the checks below index into floor tiles

  checkStairs(b, err);

  // Every tile check here uses the building as authored, with all floors open.
  const g: Grid = { building: b, tiles: copyTiles(b), opts: { unlockedFloors: b.floors.length } };
  const at = (what: string, floor: number, x: number, y: number, walkable: boolean): void => {
    const f = b.floors[floor];
    if (f === undefined) return err(`${what}: floor ${floor} does not exist`);
    if (!isInt(x) || !isInt(y) || x < 0 || y < 0 || x >= f.width || y >= f.height) {
      return err(`${what}: (${x}, ${y}) is outside floor ${floor}`);
    }
    if (walkable && isSolid(tileAt(g, floor, x, y))) {
      err(`${what}: (${x}, ${y}) on floor ${floor} is not walkable`);
    }
  };

  if (b.entries.length === 0) err('building has no entries');
  b.entries.forEach((e, i) => at(`entries[${i}]`, e.floor, e.x, e.y, true));
  b.guards.forEach((gd, i) => {
    if (gd.patrol.length === 0) err(`guards[${i}]: patrol is empty`);
    gd.patrol.forEach(([x, y], j) => at(`guards[${i}].patrol[${j}]`, gd.floor, x, y, true));
    checkAngle(`guards[${i}].facing`, gd.facing, err);
  });
  b.cameras.forEach((c, i) => {
    at(`cameras[${i}]`, c.floor, c.x, c.y, false);
    checkAngle(`cameras[${i}].angleMin`, c.angleMin, err);
    checkAngle(`cameras[${i}].angleMax`, c.angleMax, err);
    if (!isInt(c.period) || c.period < 1) err(`cameras[${i}]: period must be ≥ 1, got ${c.period}`);
  });
  b.keycards.forEach((k, i) => at(`keycards[${i}]`, k.floor, k.x, k.y, true));
  b.loot.forEach((l, i) => at(`loot[${i}]`, l.floor, l.x, l.y, true));
  at('vault door', b.vault.floor, b.vault.doorX, b.vault.doorY, false);
  b.vault.code.forEach((n, i) => {
    if (!isInt(n) || n < 0 || n > CODE_MAX) err(`vault code[${i}] must be 0–99, got ${n}`);
  });
  b.exits.forEach((e, i) => at(`exits[${i}]`, e.floor, e.x, e.y, true));
  b.policeSpawns.forEach((p, i) => at(`policeSpawns[${i}]`, p.floor, p.x, p.y, true));
  (b.decor ?? []).forEach((d, i) => {
    if (typeof d.kind !== 'string' || d.kind === '') err(`decor[${i}]: kind is empty`);
    if (!DECOR_ROTS.includes(d.rot))
      err(`decor[${i}]: rot must be 0, 90, 180 or 270, got ${d.rot}`);
    at(`decor[${i}]`, d.floor, d.x, d.y, false);
  });
  return errors;
}

/** Throws with every problem listed if the building is invalid. */
export function assertValidBuilding(b: Building): void {
  const errors = validateBuilding(b);
  if (errors.length > 0) throw new Error(`Invalid building ${b.id}:\n- ${errors.join('\n- ')}`);
}

/** Stairs up on floor f need stairs down at the same (x, y) on f + 1, and vice versa. */
function checkStairs(b: Building, err: (msg: string) => void): void {
  b.floors.forEach((f, fi) => {
    f.tiles.forEach((t, i) => {
      if (t !== Tile.StairsUp && t !== Tile.StairsDown) return;
      const up = t === Tile.StairsUp;
      const other = b.floors[up ? fi + 1 : fi - 1];
      const want = up ? Tile.StairsDown : Tile.StairsUp;
      const x = i % f.width;
      const y = Math.trunc(i / f.width);
      const where = `floor ${fi}: stairs ${up ? 'up' : 'down'} at (${x}, ${y})`;
      if (other === undefined) return err(`${where} lead to a floor that does not exist`);
      if (x >= other.width || y >= other.height || other.tiles[y * other.width + x] !== want) {
        err(
          `${where} have no matching stairs ${up ? 'down' : 'up'} on floor ${up ? fi + 1 : fi - 1}`,
        );
      }
    });
  });
}

function checkAngle(what: string, deg: number, err: (msg: string) => void): void {
  if (!isInt(deg) || deg < 0 || deg > 359) err(`${what} must be 0–359, got ${deg}`);
}

function isInt(n: number): boolean {
  return Number.isInteger(n);
}
