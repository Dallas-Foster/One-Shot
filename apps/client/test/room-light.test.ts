// Baked room lighting (render/room-light.ts) and the level instances that carry it.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Tile, createRun, getView, type Floor } from '@one-job/sim';
import { createLevel } from '../src/render/level';
import {
  BASE_LIGHT,
  LAMP_RADIUS,
  MAX_LIGHT,
  bakeFloorLight,
  falloff,
  findRooms,
  lampTiles,
  roomColours,
  roomLinks,
} from '../src/render/room-light';
import { building1, rookieBuilding } from './helpers';

const W = Tile.Wall;
const F = Tile.Floor;
const D = Tile.Door;
const G = Tile.Glass;

/** Three rooms in a row: A (big) | door | B | glass | C, walled all round. */
function strip(): Floor {
  // prettier-ignore
  const rows = [
    [W, W, W, W, W, W, W, W, W, W, W],
    [W, F, F, F, F, W, F, F, W, F, W],
    [W, F, F, F, F, D, F, F, G, F, W],
    [W, F, F, F, F, W, F, F, W, F, W],
    [W, W, W, W, W, W, W, W, W, W, W],
  ];
  return { width: 11, height: 5, tiles: rows.flat() };
}
const at = (f: Floor, x: number, y: number): number => y * f.width + x;
const rgb = (l: Float32Array, i: number): [number, number, number] => [
  l[i * 3] ?? 0,
  l[i * 3 + 1] ?? 0,
  l[i * 3 + 2] ?? 0,
];

describe('rooms', () => {
  it('splits floor tiles into rooms bounded by walls, doors and glass', () => {
    const f = strip();
    const r = findRooms(f);
    expect(r.tiles.map((t) => t.length)).toEqual([12, 6, 3]);
    expect(r.id[at(f, 1, 1)]).toBe(0);
    expect(r.id[at(f, 6, 2)]).toBe(1);
    expect(r.id[at(f, 9, 3)]).toBe(2);
    expect(r.id[at(f, 5, 2)]).toBe(-1); // the door bounds both
  });

  it('links rooms across doors and glass', () => {
    const f = strip();
    expect(roomLinks(f, findRooms(f))).toEqual([[1], [0, 2], [1]]);
  });

  it('alternates colours from the largest room (sodium) across openings', () => {
    const f = strip();
    expect(roomColours(f, findRooms(f), null)).toEqual(['sodium', 'teal', 'sodium']);
  });

  it('makes the rooms beside the vault door teal', () => {
    const f = strip();
    // Treat the glass tile as the vault door: B and C are its rooms.
    const c = roomColours(f, findRooms(f), at(f, 8, 2));
    expect(c[1]).toBe('teal');
    expect(c[2]).toBe('teal');
    expect(c[0]).toBe('sodium');
  });
});

describe('lamps', () => {
  it('sits on the 5-tile grid, or in the middle of a room the grid misses', () => {
    expect(lampTiles(20, [42, 43, 44])).toEqual([42]); // (2, 2) is on the grid
    expect(lampTiles(20, [20 + 5, 20 + 6, 20 + 7])).toEqual([26]); // middle of row 1
  });

  it('falls off from 1 at the lamp to 0 at the radius', () => {
    expect(falloff(0)).toBe(1);
    expect(falloff(LAMP_RADIUS)).toBe(0);
    expect(falloff(LAMP_RADIUS * 2)).toBe(0);
    expect(falloff(1)).toBeGreaterThan(falloff(2));
  });
});

describe('bakeFloorLight', () => {
  it('lights sodium rooms warm and teal rooms cool, brightest at the lamp', () => {
    const f = strip();
    const l = bakeFloorLight(f, null);
    const [r0, , b0] = rgb(l, at(f, 2, 2)); // room A's lamp tile (grid 2, 2)
    expect(r0).toBeGreaterThan(b0);
    const [r1, , b1] = rgb(l, at(f, 6, 2)); // room B: teal
    expect(b1).toBeGreaterThan(r1);
    expect(rgb(l, at(f, 2, 2))[0]).toBeGreaterThan(rgb(l, at(f, 4, 3))[0]);
  });

  it('gives walls the mean light of the room tiles around them', () => {
    const f = strip();
    const l = bakeFloorLight(f, null);
    const corner = rgb(l, at(f, 0, 0)); // touches only (1, 1)
    expect(corner).toEqual(rgb(l, at(f, 1, 1)));
    const lone: Floor = { width: 1, height: 1, tiles: [W] };
    expect(rgb(bakeFloorLight(lone, null), 0)).toEqual([...BASE_LIGHT].map(Math.fround));
  });

  it('bakes every real floor to finite light within range', () => {
    for (const b of [building1(), rookieBuilding()]) {
      b.floors.forEach((f, i) => {
        const v = b.vault.floor === i ? { x: b.vault.doorX, y: b.vault.doorY } : null;
        const l = bakeFloorLight(f, v);
        expect(l.length).toBe(f.tiles.length * 3);
        for (const x of l) {
          expect(Number.isFinite(x)).toBe(true);
          expect(x).toBeGreaterThan(0);
          expect(x).toBeLessThanOrEqual(MAX_LIGHT + 1e-6);
        }
      });
    }
  });

  it('lights the rookie vault room teal', () => {
    const b = rookieBuilding();
    const f = b.floors[b.vault.floor] as Floor;
    const rooms = findRooms(f);
    const colours = roomColours(f, rooms, at(f, b.vault.doorX, b.vault.doorY));
    const beside = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].map(([dx, dy]) => rooms.id[at(f, b.vault.doorX + (dx ?? 0), b.vault.doorY + (dy ?? 0))]);
    const vaultRooms = beside.filter((r): r is number => r !== undefined && r >= 0);
    expect(vaultRooms.length).toBeGreaterThan(0);
    for (const r of vaultRooms) expect(colours[r]).toBe('teal');
  });
});

describe('level instances', () => {
  it('carry the baked light as instance colours', () => {
    const b = building1();
    const view = getView(createRun(b, { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));
    const level = createLevel(b);
    level.update(view, { x: 0, y: 0 });
    const meshes: THREE.InstancedMesh[] = [];
    level.object.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) meshes.push(o);
    });
    expect(meshes.length).toBeGreaterThan(0);
    for (const m of meshes) expect(m.instanceColor).not.toBeNull();
    level.dispose();
  });
});
