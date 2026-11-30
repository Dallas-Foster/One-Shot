// Furnished floors: floor info (outdoor, drawn tiles), level surfaces, the decor renderer with the
// real kit and with placeholders, and the dev spawn helper.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DECOR } from '@one-job/shared/decor';
import { Tile, createRun, type Floor } from '@one-job/sim';
import { withSpawn } from '../src/app/practice';
import { emptyAssets } from '../src/render/assets';
import { TALL_DECOR_H, createDecor, floorItems, itemMatrix } from '../src/render/decor';
import { drawnTiles, floorInfo, floorInfoCache } from '../src/render/floor-info';
import { KNEE_H, OUTDOOR, SLAB_H, floorY, groupSurfaces, surfaceKey } from '../src/render/level';
import { realAssets } from './glb';
import { building1 } from './helpers';

const W = Tile.Wall;
const F = Tile.Floor;

/** A walled 3×3 room in the middle of a 7×5 floor with open ground round it. */
function yardFloor(): Floor {
  // prettier-ignore
  const rows = [
    [F, F, F, F, F, F, F],
    [F, W, W, W, W, W, F],
    [F, W, F, Tile.Cover, F, W, F],
    [F, W, W, W, W, W, F],
    [F, F, F, F, F, F, F],
  ];
  return { width: 7, height: 5, tiles: rows.flat() };
}

describe('floor info', () => {
  it('marks rooms that reach the edge as outdoors', () => {
    const info = floorInfo(yardFloor(), null);
    expect(info.outdoor[0]).toBe(1);
    expect(info.outdoor[2 * 7 + 2]).toBe(0); // inside the room
    expect(info.outdoor[2 * 7 + 3]).toBe(0); // cover belongs to the room it stands in
  });

  it('leaves out walls with nothing open around them', () => {
    const f: Floor = { width: 4, height: 3, tiles: [W, W, W, W, W, F, W, W, W, W, W, W] };
    const d = drawnTiles(f);
    expect(d[0]).toBe(1); // touches the floor tile diagonally
    expect(d[3]).toBe(0); // far corner: nothing open around it
    expect(d[5]).toBe(1);
  });

  it('is computed once per floor', () => {
    const get = floorInfoCache(building1());
    expect(get(0)).toBe(get(0));
    expect(get(9)).toBeNull();
  });
});

describe('level surfaces', () => {
  it('draws cover as floor and outdoor floor as ground', () => {
    expect(surfaceKey(Tile.Cover, false)).toBe(Tile.Floor);
    expect(surfaceKey(Tile.Cover, true)).toBe(OUTDOOR);
    expect(surfaceKey(Tile.Floor, true)).toBe(OUTDOOR);
    expect(surfaceKey(Tile.Wall, true)).toBe(Tile.Wall);
    const f = yardFloor();
    const g = groupSurfaces(f.tiles, floorInfo(f, null));
    expect(g.get(OUTDOOR)).toHaveLength(20); // the ring of ground round the room
    expect(g.get(Tile.Floor)).toEqual([2 * 7 + 2, 2 * 7 + 3, 2 * 7 + 4]);
  });
});

describe('decor items', () => {
  it('lists the decor of a floor and a crate on every bare cover tile', () => {
    const b = building1();
    for (let floor = 0; floor < b.floors.length; floor++) {
      const items = floorItems(b, floor);
      const f = b.floors[floor] as Floor;
      const solidTiles = items
        .filter((it) => it.def.solid)
        .reduce((n, it) => n + it.def.size[0] * it.def.size[1], 0);
      expect(solidTiles).toBe(f.tiles.filter((t) => t === Tile.Cover).length);
    }
    const bare = { ...b, decor: [] };
    expect(floorItems(bare, 0).every((it) => it.def === DECOR.crate_large)).toBe(true);
  });

  it('centres a piece on its footprint and turns it (rot 90 faces west)', () => {
    const m = itemMatrix({ x: 4, y: 6, rot: 90, def: DECOR.parked_van }, 3, new THREE.Matrix4());
    const pos = new THREE.Vector3().setFromMatrixPosition(m);
    expect(pos.toArray()).toEqual([5, 3, 6.5]); // 2×1 when turned
    const front = new THREE.Vector3(0, 0, 1).transformDirection(m);
    expect(front.x).toBeCloseTo(-1);
    const low = itemMatrix({ x: 0, y: 0, rot: 0, def: DECOR.desk }, 0, new THREE.Matrix4(), KNEE_H);
    expect(new THREE.Vector3().setFromMatrixScale(low).y).toBeCloseTo(KNEE_H);
  });
});

describe('createDecor', () => {
  const instanced = (o: THREE.Object3D): THREE.InstancedMesh[] => {
    const out: THREE.InstancedMesh[] = [];
    o.traverse((c) => {
      if (c instanceof THREE.InstancedMesh && c.parent?.visible !== false) out.push(c);
    });
    return out;
  };

  it('instances the real kit pieces per floor, lit by the room light', async () => {
    const b = building1();
    const decor = createDecor(b, await realAssets(), floorInfoCache(b));
    decor.update(1, { x: 14, y: 22 });
    const meshes = instanced(decor.object);
    expect(meshes.length).toBe(decor.batches);
    expect(decor.batches).toBeGreaterThan(5);
    expect(decor.batches).toBeLessThan(80); // a furnished floor stays cheap to draw
    for (const m of meshes) expect(m.instanceColor).not.toBeNull();
    const y = new THREE.Vector3();
    const mat = new THREE.Matrix4();
    meshes[0]?.getMatrixAt(0, mat);
    expect(y.setFromMatrixPosition(mat).y).toBeGreaterThanOrEqual(floorY(1) + SLAB_H - 0.5);
    decor.update(0, { x: 20, y: 32 });
    expect(instanced(decor.object).every((m) => m.parent?.visible === true)).toBe(true);
    decor.dispose();
  });

  it('drops tall pieces between the camera and the player to knee height', async () => {
    const b = building1();
    const decor = createDecor(b, await realAssets(), floorInfoCache(b));
    // A bookshelf in the records room on floor 1, with the player just up and left of it.
    const shelf = (b.decor ?? []).find((d) => d.floor === 1 && d.kind === 'bookshelf');
    if (shelf === undefined) throw new Error('no bookshelf on floor 1');
    const heightOf = (): number => {
      let tallest = 0;
      for (const m of instanced(decor.object)) {
        for (let j = 0; j < m.count; j++) {
          const mat = new THREE.Matrix4();
          m.getMatrixAt(j, mat);
          const p = new THREE.Vector3().setFromMatrixPosition(mat);
          if (Math.floor(p.x) !== shelf.x || Math.floor(p.z) !== shelf.y) continue;
          tallest = Math.max(tallest, new THREE.Vector3().setFromMatrixScale(mat).y);
        }
      }
      return tallest;
    };
    decor.update(1, { x: shelf.x - 1, y: shelf.y });
    expect(heightOf()).toBeCloseTo(KNEE_H);
    decor.update(1, { x: shelf.x + 3, y: shelf.y + 3 });
    expect(heightOf()).toBeCloseTo(1);
    expect(TALL_DECOR_H).toBeLessThan(1.1); // bookshelves (1.1 tall) count as tall
    decor.dispose();
  });

  it('stands placeholder boxes on cover when the kit is missing', () => {
    const b = building1();
    const decor = createDecor(b, emptyAssets(), floorInfoCache(b));
    decor.update(0, { x: 20, y: 32 });
    const meshes = instanced(decor.object);
    const count = meshes.reduce((n, m) => n + m.count, 0);
    const f = b.floors[0] as Floor;
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(f.tiles.filter((t) => t === Tile.Cover).length);
    decor.dispose();
  });
});

describe('withSpawn', () => {
  it('adds a dev entry on the given tile, and the sim runs from it', () => {
    const b = building1();
    const s = withSpawn(b, { floor: 2, x: 25, y: 24 });
    expect(s.entry).toBe(b.entries.length);
    expect(s.building.entries.at(-1)).toEqual({ name: 'Dev spawn', floor: 2, x: 25, y: 24 });
    expect(b.entries).toHaveLength(2); // the original is untouched
    const run = createRun(s.building, { seed: 1, entry: s.entry, unlockedFloors: 3, mode: 'dry' });
    expect(run.player.floor).toBe(2);
  });
});
