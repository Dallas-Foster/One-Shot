// A building map spec (ASCII floors + objects) → a Tiled JSON map that pnpm build:content converts
// like any hand-drawn map. One group per floor holds its tile layer and object layers.
import type { Decor, ExitType, KeycardColor, LootType } from '../../packages/sim/src/types';
import type { TiledLayer, TiledMap, TiledObject, TiledProperty } from '../tiled/tiled-types';
import { DECOR_CHARS, facingFor, tileFor } from './legend';

export const TILE_PX = 32;
type Spot = { floor: number; x: number; y: number };

export type MapSpec = {
  id: string;
  name: string;
  version: number;
  /** Group label per floor in the editor, e.g. "Floor 0 (ground)". */
  floorNames: readonly string[];
  /** ASCII rows per floor (tools/maps/legend.ts), all the same size. */
  floors: readonly (readonly string[])[];
  entries: readonly (Spot & { name: string })[];
  guards: readonly { id: string; floor: number; route: readonly [number, number][] }[];
  cameras: readonly (Spot & { name: string; angleMin: number; angleMax: number; period: number })[];
  keycards: readonly (Spot & { color: KeycardColor })[];
  loot: readonly (Spot & { type: LootType; name?: string; inVault?: boolean })[];
  vault: Spot & { code: string };
  exits: readonly (Spot & { name: string; type: ExitType })[];
  police: readonly Spot[];
  /** Decor beyond the furniture letters (e.g. a helipad). */
  decor?: readonly Decor[];
};

const KINDS = ['entries', 'guards', 'cameras', 'keycards', 'loot', 'vault', 'exits', 'police'];

function props(record: Record<string, string | number | boolean>): TiledProperty[] {
  return Object.entries(record).map(([name, value]) => ({
    name,
    type: typeof value === 'number' ? 'int' : typeof value === 'boolean' ? 'bool' : 'string',
    value,
  }));
}

export function specToTiled(spec: MapSpec): TiledMap {
  const height = spec.floors[0]?.length ?? 0;
  const width = spec.floors[0]?.[0]?.length ?? 0;
  let nextId = 1;
  const point = (
    x: number,
    y: number,
    name: string,
    p: Record<string, string | number | boolean> = {},
  ): TiledObject => ({
    id: nextId++,
    name,
    x: x * TILE_PX + TILE_PX / 2,
    y: y * TILE_PX + TILE_PX / 2,
    width: 0,
    height: 0,
    point: true,
    properties: props(p),
  });

  const groups: TiledLayer[] = spec.floors.map((rows, floor) => {
    if (rows.length !== height || rows.some((r) => r.length !== width))
      throw new Error(`${spec.id} floor ${floor}: every floor must be ${width}×${height}`);
    const data: number[] = [];
    const decor: TiledObject[] = [];
    rows.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        const code = tileFor(ch);
        data.push(code === null ? 0 : code + 1); // firstgid 1, gid 0 = empty (void)
        const kind = DECOR_CHARS[ch];
        if (kind !== undefined && kind !== null)
          decor.push(point(x, y, '', { kind, rot: facingFor(rows, x, y) }));
      }),
    );
    for (const d of spec.decor ?? [])
      if (d.floor === floor) decor.push(point(d.x, d.y, '', { kind: d.kind, rot: d.rot }));
    const objects = (kind: string): TiledObject[] => objectsFor(spec, kind, floor, point);
    return {
      name: spec.floorNames[floor] ?? `Floor ${floor}`,
      type: 'group',
      layers: [
        { name: `floor-${floor}`, type: 'tilelayer', width, height, data },
        ...KINDS.map((k): TiledLayer => ({
          name: `${k}-${floor}`,
          type: 'objectgroup',
          objects: objects(k),
        })),
        { name: `decor-${floor}`, type: 'objectgroup', objects: decor },
      ],
    };
  });

  return {
    width,
    height,
    tilewidth: TILE_PX,
    tileheight: TILE_PX,
    layers: groups,
    tilesets: [{ firstgid: 1, source: 'tileset.tsj' }],
    properties: props({
      name: spec.name,
      unlockDay: spec.floors.map(() => 0).join(','),
      version: spec.version,
    }),
  };
}

type PointFn = (
  x: number,
  y: number,
  name: string,
  p?: Record<string, string | number | boolean>,
) => TiledObject;

function objectsFor(spec: MapSpec, kind: string, floor: number, point: PointFn): TiledObject[] {
  const on = <T extends { floor: number }>(list: readonly T[]): T[] =>
    list.filter((o) => o.floor === floor);
  switch (kind) {
    case 'entries':
      return on(spec.entries).map((e) => point(e.x, e.y, e.name));
    case 'guards':
      return on(spec.guards).map((g) => {
        const [x0, y0] = g.route[0] ?? [0, 0];
        const o = point(x0, y0, g.id);
        delete o.point;
        o.polygon = g.route.map(([x, y]) => ({ x: (x - x0) * TILE_PX, y: (y - y0) * TILE_PX }));
        return o;
      });
    case 'cameras':
      return on(spec.cameras).map((c) =>
        point(c.x, c.y, c.name, { angleMin: c.angleMin, angleMax: c.angleMax, period: c.period }),
      );
    case 'keycards':
      return on(spec.keycards).map((k) => point(k.x, k.y, '', { color: k.color }));
    case 'loot':
      return on(spec.loot).map((l) =>
        point(
          l.x,
          l.y,
          l.name ?? '',
          l.inVault === true ? { type: l.type, inVault: true } : { type: l.type },
        ),
      );
    case 'vault':
      return spec.vault.floor === floor
        ? [point(spec.vault.x, spec.vault.y, 'vault door', { code: spec.vault.code })]
        : [];
    case 'exits':
      return on(spec.exits).map((e) => point(e.x, e.y, e.name, { type: e.type }));
    case 'police':
      return on(spec.police).map((p) => point(p.x, p.y, ''));
    default:
      return [];
  }
}
