// Object layers → building entities (docs/tiled.md, Object layers). Layers are named <kind>-<floor>;
// an object stands on the tile under its centre (or under each point, for a guard route).
// Within a kind, entities are ordered by floor, then by Tiled object id, so reordering layers in the
// editor never changes the sim's array order.
import { angleOf } from '../../packages/sim/src/fixed';
import type { Building, ExitType, KeycardColor, LootType } from '../../packages/sim/src/types';
import { flattenLayers } from './layers';
import {
  boolProp,
  intListProp,
  intProp,
  stringProp,
  type Report,
  type TiledMap,
  type TiledObject,
} from './tiled-types';

export const OBJECT_KINDS = [
  'entries',
  'guards',
  'cameras',
  'keycards',
  'loot',
  'vault',
  'exits',
  'police',
  'decor',
] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];

const OBJECT_LAYER = new RegExp(`^(${OBJECT_KINDS.join('|')})-(\\d+)$`);
const KEYCARD_COLORS: readonly KeycardColor[] = ['red', 'blue'];
const LOOT_TYPES: readonly LootType[] = ['cash', 'bonds', 'gold'];
const EXIT_TYPES: readonly ExitType[] = ['van', 'heli', 'boat'];
/** Facing for a standing guard with no `facing` property: south, toward the camera. */
const DEFAULT_STANDING_FACING = 90;

/** The entity lists the object layers supply; `vault` is null until a vault object is found. */
export type BuildingObjects = Pick<
  Building,
  'entries' | 'guards' | 'cameras' | 'keycards' | 'loot' | 'exits' | 'policeSpawns'
> & { vault: Building['vault'] | null; decor: NonNullable<Building['decor']> };

type Placed = { floor: number; obj: TiledObject };

/** Groups objects by kind, each list sorted by floor then object id. */
function collect(map: TiledMap, floorCount: number, err: Report): Map<ObjectKind, Placed[]> {
  const byKind = new Map<ObjectKind, Placed[]>(OBJECT_KINDS.map((k) => [k, []]));
  for (const layer of flattenLayers(map.layers)) {
    if (layer.type !== 'objectgroup') continue;
    const m = OBJECT_LAYER.exec(layer.name);
    if (m === null) {
      err(
        `object layer "${layer.name}" is not named <kind>-<floor> (kinds: ${OBJECT_KINDS.join(', ')})`,
      );
      continue;
    }
    const kind = m[1] as ObjectKind;
    const floor = Number(m[2]);
    if (floor >= floorCount)
      err(
        `object layer "${layer.name}" is for floor ${floor}, which has no floor-${floor} tile layer`,
      );
    for (const obj of layer.objects ?? []) byKind.get(kind)?.push({ floor, obj });
  }
  for (const list of byKind.values()) list.sort((a, b) => a.floor - b.floor || a.obj.id - b.obj.id);
  return byKind;
}

/** Tile coordinate of a pixel position. */
function tileOf(px: number, size: number): number {
  return Math.floor(px / size);
}

/** The tile under an object's centre. Tile objects are anchored at their bottom-left corner. */
function objectTile(obj: TiledObject, map: TiledMap): { x: number; y: number } {
  const w = obj.width ?? 0;
  const h = obj.height ?? 0;
  const cy = obj.gid !== undefined ? obj.y - h / 2 : obj.y + h / 2;
  return { x: tileOf(obj.x + w / 2, map.tilewidth), y: tileOf(cy, map.tileheight) };
}

function label(kind: ObjectKind, p: Placed): string {
  const name = p.obj.name !== undefined && p.obj.name !== '' ? ` "${p.obj.name}"` : '';
  return `${kind}-${p.floor} object ${p.obj.id}${name}`;
}

function oneOf<T extends string>(
  value: string | null,
  allowed: readonly T[],
  where: string,
  err: Report,
): T | null {
  if (value === null) return null;
  if ((allowed as readonly string[]).includes(value)) return value as T;
  err(`${where}: "${value}" is not one of ${allowed.join(', ')}`);
  return null;
}

/** Reads every object layer. Problems are reported; bad objects are left out. */
export function readObjects(map: TiledMap, floorCount: number, err: Report): BuildingObjects {
  const byKind = collect(map, floorCount, err);
  const list = (kind: ObjectKind): Placed[] => byKind.get(kind) ?? [];
  const out: BuildingObjects = {
    entries: [],
    guards: [],
    cameras: [],
    keycards: [],
    loot: [],
    vault: null,
    exits: [],
    policeSpawns: [],
    decor: [],
  };

  for (const p of list('entries')) {
    const name = p.obj.name ?? '';
    if (name === '')
      err(`${label('entries', p)}: give the entry a name (shown on the entry picker)`);
    else out.entries.push({ name, floor: p.floor, ...objectTile(p.obj, map) });
  }

  const ids = new Set<string>();
  for (const p of list('guards')) {
    const guard = readGuard(p, map, out.guards.length, err);
    if (guard === null) continue;
    if (ids.has(guard.id)) err(`${label('guards', p)}: guard id "${guard.id}" is used twice`);
    ids.add(guard.id);
    out.guards.push(guard);
  }

  for (const p of list('cameras')) {
    const where = label('cameras', p);
    const props = p.obj.properties;
    const angleMin = intProp(props, 'angleMin', where, err);
    const angleMax = intProp(props, 'angleMax', where, err);
    const period = intProp(props, 'period', where, err);
    if (angleMin === null || angleMax === null || period === null) continue;
    out.cameras.push({ floor: p.floor, ...objectTile(p.obj, map), angleMin, angleMax, period });
  }

  for (const p of list('keycards')) {
    const where = label('keycards', p);
    const color = oneOf(
      stringProp(p.obj.properties, 'color', where, err),
      KEYCARD_COLORS,
      where,
      err,
    );
    if (color !== null) out.keycards.push({ color, floor: p.floor, ...objectTile(p.obj, map) });
  }

  for (const p of list('loot')) {
    const where = label('loot', p);
    const type = oneOf(stringProp(p.obj.properties, 'type', where, err), LOOT_TYPES, where, err);
    const inVault = boolProp(p.obj.properties, 'inVault', where, err, false);
    if (type !== null) out.loot.push({ type, floor: p.floor, ...objectTile(p.obj, map), inVault });
  }

  const vaults = list('vault');
  if (vaults.length > 1)
    err(`there are ${vaults.length} vault objects; a building has exactly one`);
  const v = vaults[0];
  if (v !== undefined) {
    const where = label('vault', v);
    const code = intListProp(v.obj.properties, 'code', where, err);
    if (code !== null && code.length !== 3)
      err(`${where}: code needs three numbers, got ${code.length}`);
    else if (code !== null) {
      const t = objectTile(v.obj, map);
      out.vault = {
        floor: v.floor,
        doorX: t.x,
        doorY: t.y,
        code: [code[0] ?? 0, code[1] ?? 0, code[2] ?? 0],
      };
    }
  }

  for (const p of list('exits')) {
    const where = label('exits', p);
    const type = oneOf(stringProp(p.obj.properties, 'type', where, err), EXIT_TYPES, where, err);
    if (type !== null) out.exits.push({ type, floor: p.floor, ...objectTile(p.obj, map) });
  }

  for (const p of list('police'))
    out.policeSpawns.push({ floor: p.floor, ...objectTile(p.obj, map) });

  // Decor anchors on the top-left tile of its footprint (the tile under a point; a rectangle's
  // top-left corner tile). Which kinds exist and where they may stand is checked in validate.ts.
  for (const p of list('decor')) {
    const where = label('decor', p);
    const kind = stringProp(p.obj.properties, 'kind', where, err);
    const rot = intProp(p.obj.properties, 'rot', where, err, 0);
    if (kind === null || rot === null) continue;
    const anchor =
      p.obj.point === true || p.obj.gid !== undefined
        ? objectTile(p.obj, map)
        : { x: tileOf(p.obj.x + 1, map.tilewidth), y: tileOf(p.obj.y + 1, map.tileheight) };
    out.decor.push({ kind, floor: p.floor, ...anchor, rot });
  }
  return out;
}

/**
 * A guard is a polyline or polygon (patrol waypoints, looping back to the first) or a point (a
 * standing guard). `id` defaults to the object name, then g1, g2…; `facing` defaults to the
 * direction of the first leg.
 */
function readGuard(
  p: Placed,
  map: TiledMap,
  index: number,
  err: Report,
): Building['guards'][number] | null {
  const where = label('guards', p);
  const points = p.obj.polyline ?? p.obj.polygon;
  let patrol: [number, number][];
  if (points !== undefined) {
    patrol = points.map((pt) => [
      tileOf(p.obj.x + pt.x, map.tilewidth),
      tileOf(p.obj.y + pt.y, map.tileheight),
    ]);
    // Drop repeated tiles (two points in one tile) so every leg has a length.
    patrol = patrol.filter(
      (t, i) => i === 0 || t[0] !== patrol[i - 1]?.[0] || t[1] !== patrol[i - 1]?.[1],
    );
    // A polyline drawn back to its start: the sim already loops, so drop the closing point.
    const last = patrol[patrol.length - 1];
    if (patrol.length > 1 && last?.[0] === patrol[0]?.[0] && last?.[1] === patrol[0]?.[1])
      patrol.pop();
  } else if (p.obj.point === true) {
    const t = objectTile(p.obj, map);
    patrol = [[t.x, t.y]];
  } else {
    err(`${where}: a guard must be a polyline, polygon or point`);
    return null;
  }
  const first = patrol[0];
  const second = patrol[1];
  const defaultFacing =
    first !== undefined && second !== undefined
      ? angleOf(second[0] - first[0], second[1] - first[1])
      : DEFAULT_STANDING_FACING;
  const facing = intProp(p.obj.properties, 'facing', where, err, defaultFacing);
  const fallbackId = p.obj.name !== undefined && p.obj.name !== '' ? p.obj.name : `g${index + 1}`;
  const id = stringProp(p.obj.properties, 'id', where, err, fallbackId);
  if (facing === null || id === null) return null;
  return { id, floor: p.floor, patrol, facing };
}
