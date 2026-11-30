// Renderer logic that runs without WebGL: camera maths, picking, level instancing and cutaway.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Tile, createRun, getView } from '@one-job/sim';
import { groundTile } from '../src/app/game-app';
import {
  KNEE_H,
  STOREY,
  TILE_STYLE,
  createLevel,
  currentTiles,
  floorY,
  groupSurfaces,
  groupTiles,
  isCutaway,
} from '../src/render/level';
import {
  RENDER_ASPECT,
  cameraOffset,
  clientToNdc,
  fitLetterbox,
  followAlpha,
  pickGround,
} from '../src/render/view-math';
import { drawnTiles, floorInfoCache } from '../src/render/floor-info';
import { building1 } from './helpers';

const drawnCount = (f: { width: number; height: number; tiles: number[] } | undefined): number =>
  f === undefined ? 0 : drawnTiles(f).reduce((n, v) => n + v, 0);

describe('fitLetterbox', () => {
  it('fills the height of a wide window and the width of a tall one', () => {
    expect(fitLetterbox(2560, 1080)).toEqual({
      width: Math.round(1080 * RENDER_ASPECT),
      height: 1080,
    });
    expect(fitLetterbox(1000, 2000)).toEqual({
      width: 1000,
      height: Math.round(1000 / RENDER_ASPECT),
    });
  });

  it('never returns a zero size', () => {
    const r = fitLetterbox(0, 0);
    expect(r.width).toBeGreaterThan(0);
    expect(r.height).toBeGreaterThan(0);
  });
});

describe('camera maths', () => {
  it('puts the yaw-45 camera south-east of and above the target', () => {
    const o = cameraOffset(45, 35, 10);
    expect(o.x).toBeCloseTo(o.z);
    expect(o.x).toBeGreaterThan(0);
    expect(o.y).toBeCloseTo(10 * Math.sin(THREE.MathUtils.degToRad(35)));
    expect(o.length()).toBeCloseTo(10);
  });

  it('followAlpha goes from 0 towards 1 with time', () => {
    expect(followAlpha(0, 8)).toBe(0);
    expect(followAlpha(16, 8)).toBeGreaterThan(0);
    expect(followAlpha(5000, 8)).toBeCloseTo(1);
  });

  it('clientToNdc maps the rect corners to ±1', () => {
    const rect = { left: 100, top: 50, width: 200, height: 100 };
    expect(clientToNdc(100, 50, rect)).toEqual({ x: -1, y: 1 });
    expect(clientToNdc(300, 150, rect)).toEqual({ x: 1, y: -1 });
    expect(clientToNdc(200, 100, rect)).toEqual({ x: 0, y: -0 });
  });
});

describe('pickGround', () => {
  const camera = (): THREE.OrthographicCamera => {
    const c = new THREE.OrthographicCamera(-7 * RENDER_ASPECT, 7 * RENDER_ASPECT, 7, -7, 0.1, 200);
    const target = new THREE.Vector3(12.5, 0, 20.5);
    c.position.copy(target).add(cameraOffset(45, 35, 60));
    c.lookAt(target);
    return c;
  };

  it('the screen centre hits the point the camera looks at', () => {
    const p = pickGround(camera(), { x: 0, y: 0 }, 0);
    expect(p?.x).toBeCloseTo(12.5);
    expect(p?.z).toBeCloseTo(20.5);
    expect(groundTile(p ?? { x: 0, z: 0 })).toEqual({ x: 12, y: 20 });
  });

  it('screen up is sim north-west (both x and z decrease)', () => {
    const p = pickGround(camera(), { x: 0, y: 0.5 }, 0);
    expect(p?.x).toBeLessThan(12.5);
    expect(p?.z).toBeLessThan(20.5);
    expect((p?.x ?? 0) - 12.5).toBeCloseTo((p?.z ?? 0) - 20.5);
  });

  it('screen right is sim north-east (x up, z down)', () => {
    const p = pickGround(camera(), { x: 0.5, y: 0 }, 0);
    expect(p?.x).toBeGreaterThan(12.5);
    expect(p?.z).toBeLessThan(20.5);
  });
});

describe('level helpers', () => {
  it('groupTiles groups indices by code in order', () => {
    const g = groupTiles([1, 0, 1, 3]);
    expect(g.get(1)).toEqual([0, 2]);
    expect(g.get(0)).toEqual([1]);
    expect(g.get(3)).toEqual([3]);
  });

  it('currentTiles applies tile changes for that floor only', () => {
    const b = building1();
    const f = b.floors[0];
    if (f === undefined) throw new Error('no floor 0');
    const changes = [
      { floor: 0, x: 4, y: 7, tile: Tile.OpenDoor },
      { floor: 1, x: 4, y: 7, tile: Tile.OpenDoor },
    ];
    const t = currentTiles(b, changes, 0);
    expect(t[7 * f.width + 4]).toBe(Tile.OpenDoor);
    expect(t.filter((c, i) => c !== f.tiles[i])).toHaveLength(1);
    expect(currentTiles(b, [], 9)).toEqual([]);
  });

  it('isCutaway takes tiles in front of the player (towards +x +y), not behind or beside', () => {
    expect(isCutaway(11, 10, 10, 10)).toBe(true); // east
    expect(isCutaway(10, 11, 10, 10)).toBe(true); // south
    expect(isCutaway(12, 12, 10, 10)).toBe(true); // south-east, 4 steps
    expect(isCutaway(10, 10, 10, 10)).toBe(false); // own tile
    expect(isCutaway(9, 10, 10, 10)).toBe(false); // behind
    expect(isCutaway(11, 9, 10, 10)).toBe(false); // beside on screen
    expect(isCutaway(13, 13, 10, 10)).toBe(false); // too far
    expect(isCutaway(14, 9, 10, 10)).toBe(false); // too far across
  });

  it('floorY stacks floors one storey apart', () => {
    expect(floorY(0)).toBe(0);
    expect(floorY(2)).toBe(2 * STOREY);
  });
});

describe('createLevel', () => {
  const instanced = (o: THREE.Object3D): THREE.InstancedMesh[] => {
    const out: THREE.InstancedMesh[] = [];
    o.traverse((c) => {
      if (c instanceof THREE.InstancedMesh) out.push(c);
    });
    return out;
  };

  it('builds one instanced mesh per surface covering every drawn tile of the floor', () => {
    const b = building1();
    const level = createLevel(b);
    const view = getView(createRun(b, { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));
    level.update(view, { x: 19, y: 27 });
    const meshes = instanced(level.object);
    const f = b.floors[0];
    expect(meshes.reduce((n, m) => n + m.count, 0)).toBe(drawnCount(f));
    // Upstairs, the void round the building is left out.
    expect(drawnCount(b.floors[1])).toBeLessThan(b.floors[1]?.tiles.length ?? 0);
    expect(meshes.length).toBe(groupSurfaces(f?.tiles ?? [], floorInfoCache(b)(0)).size);
    // Nothing on the player's own floor is faded except glass, which is always see-through.
    const glass = TILE_STYLE[Tile.Glass]?.opacity ?? 0;
    for (const m of meshes) expect([1, glass]).toContain((m.material as THREE.Material).opacity);
  });

  it('adds the floor below at 30% opacity when upstairs', () => {
    const b = building1();
    const level = createLevel(b);
    const view = getView(createRun(b, { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));
    level.update({ ...view, player: { ...view.player, floor: 1 } }, { x: 5, y: 5 });
    const meshes = instanced(level.object);
    const faded = meshes.filter((m) => (m.material as THREE.Material).transparent);
    const total = (list: THREE.InstancedMesh[]): number => list.reduce((n, m) => n + m.count, 0);
    expect(total(meshes)).toBe(drawnCount(b.floors[0]) + drawnCount(b.floors[1]));
    const wall = faded.find((m) => m.position.y === 0 && m.count > 0 && isWallMat(m));
    expect((wall?.material as THREE.Material | undefined)?.opacity).toBeCloseTo(0.3);
  });

  it('drops walls in front of the player to knee height', () => {
    const b = building1();
    const f = b.floors[0];
    if (f === undefined) throw new Error('no floor 0');
    // Find a wall tile with a walkable tile up and to the left of it (player stands there).
    let wall = -1;
    for (let i = 0; i < f.tiles.length && wall < 0; i++) {
      const x = i % f.width;
      if (f.tiles[i] === Tile.Wall && x > 0 && f.tiles[i - 1] === Tile.Floor) wall = i;
    }
    const wx = wall % f.width;
    const wy = Math.trunc(wall / f.width);
    const level = createLevel(b);
    const view = getView(createRun(b, { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));
    const heightAt = (): number => {
      const walls = instanced(level.object).find((m) => isWallMat(m));
      if (walls === undefined) throw new Error('no wall mesh');
      const cells = groupSurfaces(f.tiles, floorInfoCache(b)(0)).get(Tile.Wall) ?? [];
      const m = new THREE.Matrix4();
      walls.getMatrixAt(cells.indexOf(wall), m);
      return new THREE.Vector3().setFromMatrixScale(m).y;
    };
    level.update(view, { x: wx - 1, y: wy }); // wall is one step east of the player
    expect(heightAt()).toBeCloseTo(KNEE_H);
    level.update(view, { x: wx + 1, y: wy }); // player past the wall: it stands again
    expect(heightAt()).toBeCloseTo(TILE_STYLE[Tile.Wall]?.height ?? 0);
  });
});

function isWallMat(m: THREE.InstancedMesh): boolean {
  const mat = m.material as THREE.MeshLambertMaterial;
  return mat.color.getHex() === (TILE_STYLE[Tile.Wall]?.color ?? -1);
}
