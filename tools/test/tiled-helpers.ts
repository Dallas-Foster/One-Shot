// Builders for converter and validator tests: ASCII floors, in-memory Tiled maps, small buildings.
import type { Building, Floor } from '../../packages/sim/src/types';
import type { TiledLayer, TiledMap, TiledObject, TiledProperty } from '../tiled/tiled-types';

/** ASCII → sim tile code, same legend as docs/tiled.md. */
export const LEGEND: Record<string, number> = {
  '.': 0,
  '#': 1,
  g: 2,
  d: 3,
  R: 4,
  B: 5,
  '^': 6,
  v: 7,
  V: 8,
  c: 10, // cover
};

export function asciiFloor(rows: readonly string[]): Floor {
  const tiles = rows.flatMap((r) =>
    [...r].map((c) => {
      const code = LEGEND[c];
      if (code === undefined) throw new Error(`unknown tile character ${c}`);
      return code;
    }),
  );
  return { width: rows[0]?.length ?? 0, height: rows.length, tiles };
}

// ── Tiled maps ───────────────────────────────────────────────────────────────

/** Pixel size of a tile in test maps: not 32, to prove the converter reads tilewidth. */
export const TS = 16;

export function props(record: Record<string, string | number | boolean>): TiledProperty[] {
  return Object.entries(record).map(([name, value]) => ({
    name,
    type: typeof value === 'number' ? 'int' : typeof value === 'boolean' ? 'bool' : 'string',
    value,
  }));
}

let nextId = 1;

/** A point object at the centre of tile (x, y). */
export function point(
  x: number,
  y: number,
  p: Record<string, string | number | boolean> = {},
  name = '',
): TiledObject {
  return {
    id: nextId++,
    name,
    x: x * TS + TS / 2,
    y: y * TS + TS / 2,
    point: true,
    properties: props(p),
  };
}

/** A polyline through the centres of the given tiles. */
export function polyline(
  tiles: [number, number][],
  name = '',
  p: Record<string, string | number> = {},
): TiledObject {
  const [x0, y0] = tiles[0] ?? [0, 0];
  return {
    id: nextId++,
    name,
    x: x0 * TS + TS / 2,
    y: y0 * TS + TS / 2,
    polyline: tiles.map(([x, y]) => ({ x: (x - x0) * TS, y: (y - y0) * TS })),
    properties: props(p),
  };
}

/** Tile layer data as gids for the one-tileset maps below (firstgid 1, gid = code + 1). */
export function gids(rows: readonly string[]): number[] {
  return asciiFloor(rows).tiles.map((c) => c + 1);
}

/** A map with one tile layer per ASCII floor and the given object layers (name → objects). */
export function tiledMap(
  floors: readonly (readonly string[])[],
  objectLayers: Record<string, TiledObject[]>,
  mapProps: Record<string, string | number> = { name: 'Test Bank', unlockDay: '0' },
): TiledMap {
  const width = floors[0]?.[0]?.length ?? 0;
  const height = floors[0]?.length ?? 0;
  const layers: TiledLayer[] = floors.map((rows, i) => ({
    name: `floor-${i}`,
    type: 'tilelayer',
    width,
    height,
    data: gids(rows),
  }));
  for (const [name, objects] of Object.entries(objectLayers))
    layers.push({ name, type: 'objectgroup', objects });
  return {
    width,
    height,
    tilewidth: TS,
    tileheight: TS,
    layers,
    tilesets: [{ firstgid: 1, source: 'tileset.tsj' }],
    properties: props(mapProps),
  };
}

/** The tileset every test map uses: 11 tiles, local id = code. */
export const TILESET = { name: 'test', tilecount: 11, tiles: [] };

// ── A small valid building for validator tests ───────────────────────────────

/**
 * Two floors. Ground: entries top-left and top-right, a door down to a hall with stairs up and the
 * van. Upper: a 2-tile vault (door at (2, 3)) holding gold, the heli exit and a guard.
 */
export function smallBank(over: Partial<Building> = {}, floors?: string[][]): Building {
  const rows = floors ?? [
    [
      '##########',
      '#........#',
      '#........#',
      '####d#####',
      '#........#',
      '#......^.#',
      '##########',
    ],
    [
      '##########',
      '#VVVV....#',
      '#V..V....#',
      '#VVVV....#',
      '#........#',
      '#......v.#',
      '##########',
    ],
  ];
  return {
    id: 'small',
    name: 'Small Bank',
    version: 1,
    floors: rows.map(asciiFloor),
    unlockDay: rows.map(() => 0), // the whole building opens Monday
    entries: [
      { name: 'West', floor: 0, x: 1, y: 1 },
      { name: 'East', floor: 0, x: 8, y: 1 },
    ],
    guards: [
      {
        id: 'g1',
        floor: 1,
        patrol: [
          [5, 4],
          [8, 4],
        ],
        facing: 0,
      },
    ],
    cameras: [{ floor: 1, x: 9, y: 4, angleMin: 135, angleMax: 225, period: 120 }],
    keycards: [],
    loot: [
      { type: 'gold', floor: 1, x: 2, y: 2, inVault: true },
      { type: 'cash', floor: 0, x: 8, y: 4, inVault: false },
    ],
    vault: { floor: 1, doorX: 2, doorY: 3, code: [10, 20, 30] },
    exits: [
      { type: 'van', floor: 0, x: 1, y: 4 },
      { type: 'heli', floor: 1, x: 8, y: 1 },
    ],
    policeSpawns: [{ floor: 0, x: 5, y: 2 }],
    ...over,
  };
}

/** A copy of b with one tile changed. */
export function withTile(b: Building, floor: number, x: number, y: number, code: number): Building {
  const floors = b.floors.map((f, i) => {
    if (i !== floor) return f;
    const tiles = f.tiles.slice();
    tiles[y * f.width + x] = code;
    return { ...f, tiles };
  });
  return { ...b, floors };
}
