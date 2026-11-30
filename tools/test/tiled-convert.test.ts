import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { convertMap } from '../tiled/convert';
import { inline } from '../tiled/format';
import type { TiledMap, TiledObject } from '../tiled/tiled-types';
import { TILESET, TS, gids, point, polyline, props, tiledMap } from './tiled-helpers';

const GROUND = ['######', '#....#', '#.d..#', '######'];
const UPPER = ['######', '#V...#', '#....#', '######'];

/** A minimal map that converts cleanly; tests change one thing each. */
function baseLayers(): Record<string, TiledObject[]> {
  return {
    'entries-0': [point(1, 1, {}, 'Front'), point(4, 1, {}, 'Side')],
    'vault-1': [point(1, 1, { code: '12-47-83' })],
    'exits-0': [point(1, 2, { type: 'van' })],
    'exits-1': [point(4, 2, { type: 'heli' })],
  };
}

function convert(map: TiledMap): ReturnType<typeof convertMap> {
  return convertMap(map, [TILESET], 'test-001');
}

describe('convertMap', () => {
  it('turns tile layers into floors and map properties into building fields', () => {
    const map = tiledMap([GROUND, UPPER], baseLayers(), {
      name: 'Test Bank',
      unlockDay: '0, 2',
      version: 3,
    });
    const { building, errors } = convert(map);
    expect(errors).toEqual([]);
    expect(building).toMatchObject({
      id: 'test-001',
      name: 'Test Bank',
      version: 3,
      unlockDay: [0, 2],
    });
    expect(building?.floors[0]).toEqual({
      width: 6,
      height: 4,
      tiles: gids(GROUND).map((g) => g - 1),
    });
    expect(building?.floors[1]?.tiles[7]).toBe(8); // the V at (1, 1)
    expect(building?.vault).toEqual({ floor: 1, doorX: 1, doorY: 1, code: [12, 47, 83] });
  });

  it('defaults version to 1 and reads empty cells as wall', () => {
    const map = tiledMap([GROUND, UPPER], baseLayers(), { name: 'B', unlockDay: '0,1' });
    const layer = map.layers[0];
    if (layer !== undefined && Array.isArray(layer.data)) layer.data[7] = 0; // (1, 1) left empty
    const { building } = convert(map);
    expect(building?.version).toBe(1);
    expect(building?.floors[0]?.tiles[7]).toBe(1);
  });

  it('maps tiles through the tileset code property and ignores flip flags', () => {
    const map = tiledMap([GROUND, UPPER], baseLayers(), { name: 'B', unlockDay: '0,1' });
    const layer = map.layers[0];
    if (layer !== undefined && Array.isArray(layer.data)) layer.data[8] = (1 + 0) | 0x80000000; // flipped floor
    const tileset = {
      tilecount: 9,
      tiles: [
        { id: 0, properties: props({ code: 0 }) },
        { id: 3, properties: props({ code: 3 }) },
      ],
    };
    const { building, errors } = convertMap(map, [tileset], 'x');
    expect(errors).toEqual([]);
    expect(building?.floors[0]?.tiles[8]).toBe(0);
  });

  it('reads Base64 tile data, plain or zlib-compressed', () => {
    const map = tiledMap([GROUND, UPPER], baseLayers(), { name: 'B', unlockDay: '0,1' });
    const bytes = Buffer.alloc(GROUND.length * 6 * 4);
    gids(GROUND).forEach((g, i) => bytes.writeUInt32LE(g, i * 4));
    const plain = convert({
      ...map,
      layers: map.layers.map((l, i) =>
        i === 0 ? { ...l, encoding: 'base64', data: bytes.toString('base64') } : l,
      ),
    });
    const zlib = convert({
      ...map,
      layers: map.layers.map((l, i) =>
        i === 0
          ? {
              ...l,
              encoding: 'base64',
              compression: 'zlib',
              data: deflateSync(bytes).toString('base64'),
            }
          : l,
      ),
    });
    expect(plain.errors).toEqual([]);
    expect(zlib.errors).toEqual([]);
    expect(zlib.building?.floors[0]).toEqual(plain.building?.floors[0]);
  });

  it('places objects on the tile under their centre, sorted by floor then object id', () => {
    const layers = baseLayers();
    const late = point(2, 1, { type: 'gold', inVault: false });
    const early = point(3, 1, { type: 'cash' });
    const rect: TiledObject = {
      id: 1,
      x: 2 * TS,
      y: 1 * TS,
      width: 2 * TS,
      height: TS,
      properties: props({ type: 'bonds' }),
    };
    const tileObject: TiledObject = {
      id: 2,
      gid: 1,
      x: 3 * TS,
      y: 3 * TS,
      width: TS,
      height: TS,
      properties: props({ color: 'red' }),
    };
    const { building, errors } = convert(
      tiledMap(
        [GROUND, UPPER],
        {
          ...layers,
          'loot-1': [late, rect],
          'loot-0': [early],
          'loot-2nd': [],
          'keycards-1': [tileObject],
        },
        { name: 'B', unlockDay: '0,1' },
      ),
    );
    expect(errors).toEqual([
      'object layer "loot-2nd" is not named <kind>-<floor> (kinds: entries, guards, cameras, keycards, loot, vault, exits, police, decor)',
    ]);
    expect(building).toBeNull();
    const ok = convert(
      tiledMap(
        [GROUND, UPPER],
        { ...layers, 'loot-1': [late, rect], 'loot-0': [early], 'keycards-1': [tileObject] },
        { name: 'B', unlockDay: '0,1' },
      ),
    );
    expect(ok.building?.keycards).toEqual([{ color: 'red', floor: 1, x: 3, y: 2 }]); // tile object: bottom-left anchor
    expect(ok.building?.loot).toEqual([
      { type: 'cash', floor: 0, x: 3, y: 1, inVault: false },
      { type: 'bonds', floor: 1, x: 3, y: 1, inVault: false }, // rectangle centre (3, 1.5)
      { type: 'gold', floor: 1, x: 2, y: 1, inVault: false },
    ]);
  });

  it('reads guards from polylines, polygons and points', () => {
    const layers = {
      ...baseLayers(),
      'guards-0': [
        polyline(
          [
            [1, 1],
            [4, 1],
            [4, 2],
            [1, 1],
          ],
          'lobby',
        ), // closing point dropped
        {
          ...polyline(
            [
              [4, 2],
              [4, 1],
            ],
            '',
            { id: 'night', facing: 45 },
          ),
          polygon: [
            { x: 0, y: 0 },
            { x: 0, y: -TS },
          ],
          polyline: undefined,
        },
        point(3, 2, {}, 'post'),
      ],
    };
    const { building, errors } = convert(
      tiledMap([GROUND, UPPER], layers, { name: 'B', unlockDay: '0,1' }),
    );
    expect(errors).toEqual([]);
    expect(building?.guards).toEqual([
      {
        id: 'lobby',
        floor: 0,
        patrol: [
          [1, 1],
          [4, 1],
          [4, 2],
        ],
        facing: 0,
      },
      {
        id: 'night',
        floor: 0,
        patrol: [
          [4, 2],
          [4, 1],
        ],
        facing: 45,
      },
      { id: 'post', floor: 0, patrol: [[3, 2]], facing: 90 },
    ]);
  });

  it('reads cameras, keycards and police spawns', () => {
    const layers = {
      ...baseLayers(),
      'cameras-1': [point(5, 1, { angleMin: 90, angleMax: 180, period: 120 })],
      'keycards-0': [point(3, 1, { color: 'blue' })],
      'police-0': [point(4, 2)],
    };
    const { building } = convert(
      tiledMap([GROUND, UPPER], layers, { name: 'B', unlockDay: '0,1' }),
    );
    expect(building?.cameras).toEqual([
      { floor: 1, x: 5, y: 1, angleMin: 90, angleMax: 180, period: 120 },
    ]);
    expect(building?.keycards).toEqual([{ color: 'blue', floor: 0, x: 3, y: 1 }]);
    expect(building?.policeSpawns).toEqual([{ floor: 0, x: 4, y: 2 }]);
  });

  it('reports every problem at once and returns no building', () => {
    const entry = point(1, 1);
    const camera = point(1, 1, { angleMin: 0, period: 'slow' });
    const loot = point(2, 1, { type: 'diamonds' });
    const vault = point(1, 1, { code: '1-2' });
    const layers: Record<string, TiledObject[]> = {
      'entries-0': [entry],
      'vault-1': [vault, point(2, 1, { code: '1-2-3' })],
      'loot-0': [loot],
      'cameras-0': [camera],
      'guards-5': [point(1, 1)],
    };
    const { building, errors } = convert(tiledMap([GROUND, UPPER], layers, { unlockDay: 'mon' }));
    expect(building).toBeNull();
    expect(errors).toEqual([
      'object layer "guards-5" is for floor 5, which has no floor-5 tile layer',
      `entries-0 object ${entry.id}: give the entry a name (shown on the entry picker)`,
      `cameras-0 object ${camera.id}: missing int property "angleMax"`,
      `cameras-0 object ${camera.id}: property "period" must be an integer, got "slow"`,
      `loot-0 object ${loot.id}: "diamonds" is not one of cash, bonds, gold`,
      'there are 2 vault objects; a building has exactly one',
      `vault-1 object ${vault.id}: code needs three numbers, got 2`,
      'map: missing string property "name"',
      'map: property "unlockDay" must list whole numbers like "0,1,2", got "mon"',
    ]);
  });

  it('rejects badly named or missing floor layers and unknown tiles', () => {
    const map = tiledMap([GROUND, UPPER], baseLayers(), { name: 'B', unlockDay: '0,1' });
    const renamed = {
      ...map,
      layers: map.layers.map((l) => (l.name === 'floor-1' ? { ...l, name: 'floor-2' } : l)),
    };
    expect(convert(renamed).errors).toContain('tile layer "floor-2" skips a floor number');
    const odd = {
      ...map,
      layers: map.layers.map((l) => (l.name === 'floor-1' ? { ...l, name: 'Upper' } : l)),
    };
    expect(convert(odd).errors).toContain('tile layer "Upper" is not named floor-N');
    const unknown = tiledMap([GROUND, UPPER], baseLayers(), { name: 'B', unlockDay: '0,1' });
    const layer = unknown.layers[0];
    if (layer !== undefined && Array.isArray(layer.data)) layer.data[7] = 42;
    expect(convert(unknown).errors).toEqual([
      'layer "floor-0": tile gid 42 at (1, 1) has no sim code 0–8 or 10',
    ]);
  });

  it('asks for a vault when there is none', () => {
    const layers = baseLayers();
    delete layers['vault-1'];
    expect(
      convert(tiledMap([GROUND, UPPER], layers, { name: 'B', unlockDay: '0,1' })).errors,
    ).toEqual(['there is no vault: add a point to a vault-N object layer on the vault door tile']);
  });
});

describe('inline', () => {
  it('writes values on one line with spaces', () => {
    expect(inline({ a: [1, [2, 3]], b: 'x', c: true, d: {} })).toBe(
      '{ "a": [1, [2, 3]], "b": "x", "c": true, "d": {} }',
    );
  });

  it('reads cover tiles and decor objects (kind, rot; anchored on the top-left tile)', () => {
    const ground = ['######', '#.c..#', '#.dc.#', '######'];
    const rect: TiledObject = {
      id: 900,
      x: 3 * TS,
      y: 2 * TS,
      width: TS,
      height: TS,
      properties: props({ kind: 'desk', rot: 90 }),
    };
    const map = tiledMap([ground, UPPER], {
      ...baseLayers(),
      'decor-0': [point(2, 1, { kind: 'crate_stack' }), rect],
    });
    const { building, errors } = convert(map);
    expect(errors).toEqual([]);
    expect(building?.floors[0]?.tiles[1 * 6 + 2]).toBe(10);
    expect(building?.decor).toEqual([
      { kind: 'crate_stack', floor: 0, x: 2, y: 1, rot: 0 },
      { kind: 'desk', floor: 0, x: 3, y: 2, rot: 90 },
    ]);
  });

  it('rejects the runtime-only open door code in a map', () => {
    const map = tiledMap([GROUND, UPPER], baseLayers());
    const layer = map.layers[0];
    if (Array.isArray(layer?.data)) layer.data[7] = 9 + 1;
    expect(convert(map).errors).toEqual([
      'layer "floor-0": tile gid 10 at (1, 1) has no sim code 0–8 or 10',
    ]);
  });
});
