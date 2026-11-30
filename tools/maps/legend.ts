// ASCII legend for generated building maps (tools/maps/*.ts → content/tiled/<id>.tmj).
// One character per tile: plain tiles, and furniture letters that become a tile (cover for solid
// pieces, floor for walkable ones) plus a decor object. Facing is worked out from the neighbours.
import { DECOR, type DecorKind } from '../../packages/shared/src/decor';
import { Tile } from '../../packages/sim/src/types';

/** Plain tiles. ' ' is void: an empty cell (a wall to the sim, not drawn by the game). */
export const TILE_CHARS: Readonly<Record<string, number | null>> = {
  '.': Tile.Floor,
  '#': Tile.Wall,
  ' ': null,
  g: Tile.Glass,
  d: Tile.Door,
  R: Tile.RedDoor,
  B: Tile.BlueDoor,
  '^': Tile.StairsUp,
  v: Tile.StairsDown,
  V: Tile.VaultWall,
};

/** Furniture letters. 'n' is the second tile of a parked van ('N' above it). */
export const DECOR_CHARS: Readonly<Record<string, DecorKind | null>> = {
  D: 'desk',
  C: 'desk_computer',
  F: 'filing_cabinet',
  S: 'bookshelf',
  o: 'sofa',
  T: 'coffee_table',
  K: 'counter',
  w: 'water_cooler',
  P: 'plant_pot',
  L: 'locker',
  Q: 'server_rack',
  M: 'vending_machine',
  X: 'deposit_boxes',
  H: 'cash_trolley',
  x: 'crate_large',
  z: 'crate_stack',
  b: 'barrel',
  f: 'fence',
  A: 'roof_ac_unit',
  N: 'parked_van',
  n: null,
  h: 'office_chair',
  c: 'chair',
  u: 'bin',
  l: 'lamp_floor',
  k: 'crate_small',
  p: 'pallet',
  y: 'traffic_cone',
  j: 'dock_bollard',
  r: 'roof_vent',
};

/** Sim tile code for a character, or null for void. Throws on an unknown character. */
export function tileFor(ch: string): number | null {
  if (ch in TILE_CHARS) return TILE_CHARS[ch] ?? null;
  if (ch === 'n') return Tile.Cover;
  const kind = DECOR_CHARS[ch];
  if (kind === undefined || kind === null) throw new Error(`unknown map character "${ch}"`);
  return DECOR[kind].solid ? Tile.Cover : Tile.Floor;
}

const BACKING = new Set(['#', ' ', 'g', 'V', 'd', 'R', 'B']);
const TABLES = new Set(['C', 'D', 'T', 'K']);
const CHAIRS = new Set(['h', 'c']);
/** N, E, S, W neighbour and the rot that faces away from it (rot 0 = front to +y, south). */
const AWAY: readonly [number, number, number][] = [
  [0, -1, 0],
  [1, 0, 90],
  [0, 1, 180],
  [-1, 0, 270],
];

/**
 * Facing for the furniture at (x, y): chairs turn to a table beside them; counters face south
 * (the public side); everything else puts its back to a wall, else faces south.
 */
export function facingFor(rows: readonly string[], x: number, y: number): number {
  const ch = rows[y]?.[x] ?? ' ';
  const at = (dx: number, dy: number): string => rows[y + dy]?.[x + dx] ?? ' ';
  if (ch === 'K' || ch === 'N') return 0;
  if (CHAIRS.has(ch)) {
    for (const [dx, dy, rot] of AWAY) if (TABLES.has(at(dx, dy))) return (rot + 180) % 360;
  }
  for (const [dx, dy, rot] of AWAY) if (BACKING.has(at(dx, dy))) return rot;
  return 0;
}
