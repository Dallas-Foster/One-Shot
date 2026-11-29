// The parts of Tiled's JSON map (.tmj) and tileset (.tsj) formats the converter reads, plus helpers
// for custom properties. Conventions are in docs/tiled.md.
// Maps come from a file, so readers check shapes at runtime and report problems with context.

export type TiledProperty = { name: string; type?: string; value: unknown };

export type TiledPoint = { x: number; y: number };

export type TiledObject = {
  id: number;
  name?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  point?: boolean;
  gid?: number;
  polyline?: TiledPoint[];
  polygon?: TiledPoint[];
  properties?: TiledProperty[];
};

export type TiledLayer = {
  id?: number;
  name: string;
  type: string; // 'tilelayer' | 'objectgroup' | 'group' | 'imagelayer'
  width?: number;
  height?: number;
  data?: number[] | string;
  encoding?: string; // 'csv' (data is an array) | 'base64'
  compression?: string; // '' | 'zlib' | 'gzip' | 'zstd'
  chunks?: unknown;
  objects?: TiledObject[];
  layers?: TiledLayer[];
};

export type TiledTile = { id: number; properties?: TiledProperty[] };

/** A tileset as stored in a .tsj file, or embedded in a map's tilesets list. */
export type TiledTileset = { name?: string; tilecount?: number; tiles?: TiledTile[] };

export type TiledTilesetRef = TiledTileset & { firstgid: number; source?: string };

export type TiledMap = {
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  orientation?: string;
  infinite?: boolean;
  layers: TiledLayer[];
  tilesets: TiledTilesetRef[];
  properties?: TiledProperty[];
};

/** Collects problems instead of stopping at the first, so authors see everything at once. */
export type Report = (msg: string) => void;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Checks the fields the converter relies on; returns the map or null after reporting why not. */
export function asTiledMap(v: unknown, err: Report): TiledMap | null {
  if (!isRecord(v)) {
    err('not a Tiled map: expected a JSON object');
    return null;
  }
  const bad: string[] = [];
  for (const key of ['width', 'height', 'tilewidth', 'tileheight']) {
    const n = v[key];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) bad.push(key);
  }
  if (!Array.isArray(v.layers)) bad.push('layers');
  if (!Array.isArray(v.tilesets)) bad.push('tilesets');
  if (bad.length > 0) {
    err(`not a Tiled map: missing or invalid ${bad.join(', ')}`);
    return null;
  }
  if (v.orientation !== undefined && v.orientation !== 'orthogonal') {
    err(`map orientation must be orthogonal, got ${String(v.orientation)}`);
    return null;
  }
  if (v.infinite === true) {
    err('map is infinite: set Map > Map Properties > Infinite off so floors have a fixed size');
    return null;
  }
  return v as TiledMap;
}

export function asTiledTileset(v: unknown, err: Report): TiledTileset | null {
  if (!isRecord(v) || (v.tiles !== undefined && !Array.isArray(v.tiles))) {
    err('not a Tiled tileset: expected an object with an optional tiles array');
    return null;
  }
  return v as TiledTileset;
}

// ── Custom properties ────────────────────────────────────────────────────────

export function findProp(props: TiledProperty[] | undefined, name: string): TiledProperty | null {
  return props?.find((p) => p.name === name) ?? null;
}

/** An int property, or `fallback` if absent. Strings holding an integer are accepted. */
export function intProp(
  props: TiledProperty[] | undefined,
  name: string,
  where: string,
  err: Report,
  fallback?: number,
): number | null {
  const p = findProp(props, name);
  if (p === null) {
    if (fallback !== undefined) return fallback;
    err(`${where}: missing int property "${name}"`);
    return null;
  }
  const n =
    typeof p.value === 'string' && /^-?\d+$/.test(p.value.trim()) ? Number(p.value) : p.value;
  if (typeof n !== 'number' || !Number.isInteger(n)) {
    err(`${where}: property "${name}" must be an integer, got ${JSON.stringify(p.value)}`);
    return null;
  }
  return n;
}

export function stringProp(
  props: TiledProperty[] | undefined,
  name: string,
  where: string,
  err: Report,
  fallback?: string,
): string | null {
  const p = findProp(props, name);
  if (p === null) {
    if (fallback !== undefined) return fallback;
    err(`${where}: missing string property "${name}"`);
    return null;
  }
  if (typeof p.value !== 'string') {
    err(`${where}: property "${name}" must be a string, got ${JSON.stringify(p.value)}`);
    return null;
  }
  return p.value;
}

export function boolProp(
  props: TiledProperty[] | undefined,
  name: string,
  where: string,
  err: Report,
  fallback: boolean,
): boolean {
  const p = findProp(props, name);
  if (p === null) return fallback;
  if (typeof p.value !== 'boolean') {
    err(`${where}: property "${name}" must be a bool, got ${JSON.stringify(p.value)}`);
    return fallback;
  }
  return p.value;
}

/** A string property holding integers separated by commas, dashes or spaces, e.g. "12-47-83". */
export function intListProp(
  props: TiledProperty[] | undefined,
  name: string,
  where: string,
  err: Report,
): number[] | null {
  const p = findProp(props, name);
  if (p === null) {
    err(`${where}: missing property "${name}"`);
    return null;
  }
  if (typeof p.value === 'number' && Number.isInteger(p.value)) return [p.value];
  const parts = typeof p.value === 'string' ? p.value.trim().split(/[\s,-]+/) : [];
  if (parts.length === 0 || parts.some((s) => !/^\d+$/.test(s))) {
    err(
      `${where}: property "${name}" must list whole numbers like "0,1,2", got ${JSON.stringify(p.value)}`,
    );
    return null;
  }
  return parts.map(Number);
}
