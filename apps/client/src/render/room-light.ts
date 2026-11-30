// Room lighting (docs/spec-client.md, Lighting): sodium-orange and teal lamps per room, baked into
// per-tile colours that the level multiplies into its instances (the instanced form of vertex
// colours), so lighting costs nothing per frame. The building JSON has no lights, so the bake
// reads rooms off the tile grid:
//   rooms   = 4-connected floor/stairs/cover regions; walls, doors and glass bound them
//   colours = the vault's rooms are teal; the rest alternate across doors and glass, starting
//             from the largest room in sodium orange (halls warm, side rooms cool)
//   lamps   = a 5-tile grid inside each room (or its middle tile, if the grid misses it); each
//             lamp lights its own room's tiles with a falloff, walls take their neighbours' light
// Rooms come from the building as authored, so opening a door or cutting glass never re-lights.
import { Tile, type Floor } from '@one-job/sim';

export type LampColour = 'sodium' | 'teal';
export type Rgb = readonly [number, number, number];

/** Linear multipliers (1 = the tile's own colour under the scene lights). */
export const LAMP_RGB: Readonly<Record<LampColour, Rgb>> = {
  sodium: [1.0, 0.58, 0.24],
  teal: [0.28, 0.8, 0.84],
};
export const BASE_LIGHT: Rgb = [0.32, 0.34, 0.4];
export const LAMP_POWER = 1.2;
export const LAMP_RADIUS = 4.5; // tiles
export const LAMP_SPACING = 5;
export const MAX_LIGHT = 1.6;

/** Tiles that make up a room's interior; everything else bounds rooms. */
export function isInterior(code: number): boolean {
  return (
    code === Tile.Floor || code === Tile.StairsUp || code === Tile.StairsDown || code === Tile.Cover // furniture stands inside a room; it never splits one
  );
}

/** Bounds that join the rooms on either side for colouring (you can see or walk through). */
function isOpening(code: number): boolean {
  return (
    code === Tile.Door ||
    code === Tile.RedDoor ||
    code === Tile.BlueDoor ||
    code === Tile.OpenDoor ||
    code === Tile.Glass
  );
}

export type Rooms = {
  /** Room id per tile, −1 for bounds. Ids follow row-major order of each room's first tile. */
  id: Int32Array;
  /** Tile indices per room, row-major. */
  tiles: number[][];
};

const DIRS4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

export function findRooms(f: Floor): Rooms {
  const id = new Int32Array(f.tiles.length).fill(-1);
  const tiles: number[][] = [];
  for (let start = 0; start < f.tiles.length; start++) {
    if (id[start] !== -1 || !isInterior(f.tiles[start] ?? Tile.Wall)) continue;
    const room = tiles.length;
    const members: number[] = [];
    const queue = [start];
    id[start] = room;
    for (let q = 0; q < queue.length; q++) {
      const cell = queue[q] ?? 0;
      members.push(cell);
      const x = cell % f.width;
      const y = Math.trunc(cell / f.width);
      for (const [dx, dy] of DIRS4) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= f.width || ny >= f.height) continue;
        const n = ny * f.width + nx;
        if (id[n] !== -1 || !isInterior(f.tiles[n] ?? Tile.Wall)) continue;
        id[n] = room;
        queue.push(n);
      }
    }
    tiles.push(members.sort((a, b) => a - b));
  }
  return { id, tiles };
}

/** Rooms on either side of each door or glass tile, as sorted neighbour lists. */
export function roomLinks(f: Floor, rooms: Rooms): number[][] {
  const links = rooms.tiles.map(() => new Set<number>());
  f.tiles.forEach((code, cell) => {
    if (!isOpening(code)) return;
    const near = neighbourRooms(f, rooms, cell);
    for (const a of near) for (const b of near) if (a !== b) links[a]?.add(b);
  });
  return links.map((s) => [...s].sort((a, b) => a - b));
}

function neighbourRooms(f: Floor, rooms: Rooms, cell: number): number[] {
  const x = cell % f.width;
  const y = Math.trunc(cell / f.width);
  const out: number[] = [];
  for (const [dx, dy] of DIRS4) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= f.width || ny >= f.height) continue;
    const r = rooms.id[ny * f.width + nx] ?? -1;
    if (r >= 0 && !out.includes(r)) out.push(r);
  }
  return out;
}

/**
 * A colour per room. `vaultDoor` (a tile index on this floor) makes the rooms beside it teal.
 * Then breadth-first from the largest uncoloured room: each room takes the other colour from the
 * room it was reached from (the first room of each group is sodium).
 */
export function roomColours(f: Floor, rooms: Rooms, vaultDoor: number | null): LampColour[] {
  const n = rooms.tiles.length;
  const fixed = new Set(vaultDoor === null ? [] : neighbourRooms(f, rooms, vaultDoor));
  const colour: (LampColour | null)[] = rooms.tiles.map((_, r) => (fixed.has(r) ? 'teal' : null));
  const seen = new Set<number>();
  const links = roomLinks(f, rooms);
  const bySize = [...Array(n).keys()].sort(
    (a, b) => (rooms.tiles[b]?.length ?? 0) - (rooms.tiles[a]?.length ?? 0) || a - b,
  );
  for (const root of bySize) {
    if (seen.has(root)) continue;
    seen.add(root);
    colour[root] ??= 'sodium';
    const queue = [root];
    for (let q = 0; q < queue.length; q++) {
      const r = queue[q] ?? 0;
      const next: LampColour = colour[r] === 'sodium' ? 'teal' : 'sodium';
      for (const m of links[r] ?? []) {
        if (seen.has(m)) continue;
        seen.add(m);
        colour[m] ??= next;
        queue.push(m);
      }
    }
  }
  return colour.map((c) => c ?? 'sodium');
}

/** Lamp tiles in one room: the spacing grid, or the room tile nearest its centre. */
export function lampTiles(width: number, members: readonly number[]): number[] {
  const half = Math.trunc(LAMP_SPACING / 2);
  const grid = members.filter(
    (c) => (c % width) % LAMP_SPACING === half && Math.trunc(c / width) % LAMP_SPACING === half,
  );
  if (grid.length > 0 || members.length === 0) return grid;
  let cx = 0;
  let cy = 0;
  for (const c of members) {
    cx += c % width;
    cy += Math.trunc(c / width);
  }
  cx /= members.length;
  cy /= members.length;
  let best = members[0] ?? 0;
  let bestD = Infinity;
  for (const c of members) {
    const d = ((c % width) - cx) ** 2 + (Math.trunc(c / width) - cy) ** 2;
    if (d < bestD) [best, bestD] = [c, d];
  }
  return [best];
}

/** Light falloff of one lamp at a distance in tiles: 1 at the lamp, 0 at LAMP_RADIUS. */
export function falloff(d: number): number {
  const t = Math.max(0, 1 - d / LAMP_RADIUS);
  return t * t;
}

/** Rooms that reach the edge of the floor: outdoors (the street, the yard). */
export function outdoorRooms(f: Floor, rooms: Rooms): Set<number> {
  const out = new Set<number>();
  rooms.tiles.forEach((members, r) => {
    const edge = members.some((c) => {
      const x = c % f.width;
      const y = Math.trunc(c / f.width);
      return x === 0 || y === 0 || x === f.width - 1 || y === f.height - 1;
    });
    if (edge) out.add(r);
  });
  return out;
}

/** Per-tile linear light (r, g, b per tile) for one floor as authored. */
export function bakeFloorLight(
  f: Floor,
  vaultDoor: { x: number; y: number } | null,
  rooms: Rooms = findRooms(f),
): Float32Array {
  const door = vaultDoor === null ? null : vaultDoor.y * f.width + vaultDoor.x;
  const colours = roomColours(f, rooms, door);
  const out = new Float32Array(f.tiles.length * 3);
  const lit = new Uint8Array(f.tiles.length);
  rooms.tiles.forEach((members, r) => {
    const rgb = LAMP_RGB[colours[r] ?? 'sodium'];
    const lamps = lampTiles(f.width, members);
    for (const c of members) {
      const x = c % f.width;
      const y = Math.trunc(c / f.width);
      let k = 0;
      for (const l of lamps)
        k += falloff(Math.hypot((l % f.width) - x, Math.trunc(l / f.width) - y));
      for (let ch = 0; ch < 3; ch++) {
        out[c * 3 + ch] = Math.min(
          MAX_LIGHT,
          (BASE_LIGHT[ch] ?? 0) + (rgb[ch] ?? 0) * LAMP_POWER * k,
        );
      }
      lit[c] = 1;
    }
  });
  // Bounds (walls, doors, glass) take the mean light of the room tiles around them.
  for (let c = 0; c < f.tiles.length; c++) {
    if (lit[c] === 1) continue;
    const x = c % f.width;
    const y = Math.trunc(c / f.width);
    const sum = [0, 0, 0];
    let count = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= f.width || ny >= f.height) continue;
        const n = ny * f.width + nx;
        if (lit[n] !== 1) continue;
        for (let ch = 0; ch < 3; ch++) sum[ch] = (sum[ch] ?? 0) + (out[n * 3 + ch] ?? 0);
        count++;
      }
    for (let ch = 0; ch < 3; ch++)
      out[c * 3 + ch] = count === 0 ? (BASE_LIGHT[ch] ?? 0) : (sum[ch] ?? 0) / count;
  }
  return out;
}
