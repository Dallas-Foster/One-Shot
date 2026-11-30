// Tile layers → sim floors (docs/tiled.md, Tile layers). Each floor is a tile layer named floor-N;
// a tile's sim code is its tileset `code` property (or its local id when the property is absent),
// and an empty cell is a wall.
import { gunzipSync, inflateSync } from 'node:zlib';
import type { Floor } from '../../packages/sim/src/types';
import {
  intProp,
  type Report,
  type TiledLayer,
  type TiledMap,
  type TiledTileset,
} from './tiled-types';

/** Highest tile code a building may contain; 9 (OpenDoor) exists only at runtime. */
export const MAX_TILE_CODE = 10;
const RUNTIME_ONLY_CODE = 9;
/** Code given to empty cells: outside the building is solid. */
export const EMPTY_CODE = 1;
/** Tiled stores flip and rotation flags in the top four bits of a gid. */
const GID_MASK = 0x0fffffff;

const FLOOR_LAYER = /^floor-(\d+)$/;

/** Every tile and object layer in file order, with group layers opened up. */
export function flattenLayers(layers: readonly TiledLayer[]): TiledLayer[] {
  const out: TiledLayer[] = [];
  for (const layer of layers) {
    if (layer.type === 'group') out.push(...flattenLayers(layer.layers ?? []));
    else out.push(layer);
  }
  return out;
}

/** Maps a gid (flags stripped) to its sim tile code, or null if no tileset holds it. */
export type GidLookup = (gid: number) => number | null;

/**
 * Builds the gid lookup from the map's tilesets in firstgid order. `resolved[i]` is the tileset
 * for map.tilesets[i] (loaded from its .tsj source, or the embedded entry itself).
 */
export function gidLookup(
  map: TiledMap,
  resolved: readonly TiledTileset[],
  err: Report,
): GidLookup {
  const sets = map.tilesets
    .map((ref, i) => ({
      firstgid: ref.firstgid,
      codes: tileCodes(resolved[i], ref.source ?? `tileset ${i}`, err),
    }))
    .sort((a, b) => a.firstgid - b.firstgid);
  return (gid) => {
    let found: number | null = null;
    for (const s of sets) {
      if (gid < s.firstgid) break;
      found = s.codes.get(gid - s.firstgid) ?? (s.codes.size === 0 ? gid - s.firstgid : null);
    }
    return found;
  };
}

/** Local tile id → sim code for one tileset. Tiles without a `code` property use their id. */
function tileCodes(ts: TiledTileset | undefined, where: string, err: Report): Map<number, number> {
  const codes = new Map<number, number>();
  const count = ts?.tilecount ?? 0;
  for (let id = 0; id < count; id++) codes.set(id, id);
  for (const t of ts?.tiles ?? []) {
    const code = intProp(t.properties, 'code', `${where} tile ${t.id}`, err, t.id);
    if (code !== null) codes.set(t.id, code);
  }
  return codes;
}

/** Raw gids of a finite tile layer, decoding base64 (optionally zlib or gzip) data. */
export function layerGids(layer: TiledLayer, err: Report): number[] | null {
  const where = `layer "${layer.name}"`;
  if (layer.chunks !== undefined) {
    err(`${where}: chunked data means an infinite map; turn Infinite off`);
    return null;
  }
  if (Array.isArray(layer.data)) return layer.data;
  if (typeof layer.data !== 'string' || layer.encoding !== 'base64') {
    err(`${where}: tile data must be CSV or Base64`);
    return null;
  }
  let bytes = Buffer.from(layer.data, 'base64');
  const compression = layer.compression ?? '';
  if (compression === 'zlib') bytes = inflateSync(bytes);
  else if (compression === 'gzip') bytes = gunzipSync(bytes);
  else if (compression !== '') {
    err(`${where}: ${compression} compression is not supported; use CSV, or Base64 with zlib`);
    return null;
  }
  const gids: number[] = [];
  for (let i = 0; i + 4 <= bytes.length; i += 4) gids.push(bytes.readUInt32LE(i));
  return gids;
}

/**
 * Reads floor-0 … floor-N into sim floors. Floors must be numbered from 0 without gaps, and every
 * cell must map to a tile code 0–8.
 */
export function readFloors(map: TiledMap, lookup: GidLookup, err: Report): Floor[] {
  const byIndex = new Map<number, TiledLayer>();
  for (const layer of flattenLayers(map.layers)) {
    if (layer.type !== 'tilelayer') continue;
    const m = FLOOR_LAYER.exec(layer.name);
    if (m === null) {
      err(`tile layer "${layer.name}" is not named floor-N`);
      continue;
    }
    const index = Number(m[1]);
    if (byIndex.has(index)) err(`there are two tile layers named "${layer.name}"`);
    else byIndex.set(index, layer);
  }
  if (byIndex.size === 0) err('the map has no floor-0 tile layer');

  const floors: Floor[] = [];
  for (let i = 0; byIndex.has(i); i++) {
    const layer = byIndex.get(i);
    if (layer !== undefined) floors.push(readFloor(layer, map, lookup, err));
  }
  for (const index of byIndex.keys()) {
    if (index >= floors.length) err(`tile layer "floor-${index}" skips a floor number`);
  }
  return floors;
}

function readFloor(layer: TiledLayer, map: TiledMap, lookup: GidLookup, err: Report): Floor {
  const width = layer.width ?? map.width;
  const height = layer.height ?? map.height;
  const gids = layerGids(layer, err) ?? [];
  if (gids.length !== width * height) {
    err(`layer "${layer.name}": ${gids.length} cells for ${width}×${height}`);
  }
  const tiles: number[] = [];
  const unknown = new Set<number>();
  for (let i = 0; i < width * height; i++) {
    const gid = (gids[i] ?? 0) & GID_MASK;
    if (gid === 0) {
      tiles.push(EMPTY_CODE);
      continue;
    }
    const code = lookup(gid);
    if (code === null || code < 0 || code > MAX_TILE_CODE || code === RUNTIME_ONLY_CODE) {
      if (!unknown.has(gid)) {
        unknown.add(gid);
        err(
          `layer "${layer.name}": tile gid ${gid} at (${i % width}, ${Math.trunc(i / width)}) has no sim code 0–8 or 10`,
        );
      }
      tiles.push(EMPTY_CODE);
      continue;
    }
    tiles.push(code);
  }
  return { width, height, tiles };
}
