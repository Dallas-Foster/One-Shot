// Level geometry (docs/spec-client.md, Rendering → Level): one InstancedMesh per tile type for the
// player's floor, plus the floor below at 30% opacity. Walls between the camera and the player
// drop to knee height. World space: 1 tile = 1 unit, sim x → +x, sim y → +z, floor f at y = f × STOREY.
import * as THREE from 'three';
import { Tile, type Building, type RunView } from '@one-job/sim';

export const STOREY = 3;
export const SLAB_H = 0.1;
export const WALL_H = 1.3;
export const KNEE_H = 0.3;
export const BELOW_OPACITY = 0.3;
/** Cutaway reach toward the camera, in (dx + dy) tile steps, and half-width across the view. */
export const CUT_DEPTH = 4;
export const CUT_HALF_WIDTH = 3;

type TileStyle = { color: number; height: number; tall: boolean; opacity: number };
const style = (color: number, height: number, tall: boolean, opacity = 1): TileStyle => ({
  color,
  height,
  tall,
  opacity,
});

/** Placeholder look per tile code. Tall tiles take part in the cutaway. */
export const TILE_STYLE: Readonly<Record<number, TileStyle>> = {
  [Tile.Floor]: style(0x4f545c, SLAB_H, false),
  [Tile.Wall]: style(0xb8b2a6, WALL_H, true),
  [Tile.Glass]: style(0x7fd4e8, WALL_H, true, 0.45),
  [Tile.Door]: style(0x8a5a32, WALL_H * 0.9, true),
  [Tile.RedDoor]: style(0xc0392b, WALL_H * 0.9, true),
  [Tile.BlueDoor]: style(0x2e5bd0, WALL_H * 0.9, true),
  [Tile.StairsUp]: style(0xd9c25a, SLAB_H * 3, false),
  [Tile.StairsDown]: style(0x9a7cd0, SLAB_H, false),
  [Tile.VaultWall]: style(0x353a44, WALL_H, true),
  [Tile.OpenDoor]: style(0x6b4a2c, SLAB_H, false),
};

/** World y of floor f's ground. */
export function floorY(floor: number): number {
  return floor * STOREY;
}

/** Tile indices grouped by tile code, in row-major order. */
export function groupTiles(tiles: readonly number[]): Map<number, number[]> {
  const groups = new Map<number, number[]>();
  tiles.forEach((code, i) => {
    const list = groups.get(code);
    if (list === undefined) groups.set(code, [i]);
    else list.push(i);
  });
  return groups;
}

/** A floor's tiles as the run sees them now: building JSON plus the view's tile changes. */
export function currentTiles(
  b: Building,
  changes: RunView['tileChanges'],
  floor: number,
): number[] {
  const f = b.floors[floor];
  if (f === undefined) return [];
  const tiles = f.tiles.slice();
  for (const c of changes) if (c.floor === floor) tiles[c.y * f.width + c.x] = c.tile;
  return tiles;
}

/**
 * True if a tall tile at (tx, ty) sits between the camera and a player on tile (px, py). The
 * camera looks from +x +z, so tiles with a larger x + y are nearer to it.
 */
export function isCutaway(tx: number, ty: number, px: number, py: number): boolean {
  const ahead = tx - px + (ty - py);
  const across = Math.abs(tx - px - (ty - py));
  return ahead >= 1 && ahead <= CUT_DEPTH && across <= CUT_HALF_WIDTH;
}

const box = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5); // base on y = 0
const tmp = new THREE.Matrix4();

type Batch = { code: number; mesh: THREE.InstancedMesh; cells: number[] };

/** One floor's worth of instanced meshes. */
class Layer {
  readonly group = new THREE.Group();
  private batches: Batch[] = [];
  private width = 1;
  private baseY = 0;

  constructor(private readonly opacity: number) {}

  build(tiles: readonly number[], width: number, baseY: number): void {
    this.clear();
    this.width = width;
    this.baseY = baseY;
    for (const [code, cells] of groupTiles(tiles)) {
      const s = TILE_STYLE[code];
      if (s === undefined) continue;
      const alpha = s.opacity * this.opacity;
      const material = new THREE.MeshLambertMaterial({
        color: s.color,
        transparent: alpha < 1,
        opacity: alpha,
        depthWrite: alpha >= 1,
      });
      const mesh = new THREE.InstancedMesh(box, material, cells.length);
      this.batches.push({ code, mesh, cells });
      this.group.add(mesh);
    }
    this.layout(null);
  }

  /** Set every instance's matrix; tall tiles near `cut` (player tile) drop to knee height. */
  layout(cut: { x: number; y: number } | null): void {
    for (const b of this.batches) {
      const s = TILE_STYLE[b.code];
      if (s === undefined) continue;
      b.cells.forEach((cell, j) => {
        const tx = cell % this.width;
        const ty = Math.trunc(cell / this.width);
        const low = s.tall && cut !== null && isCutaway(tx, ty, cut.x, cut.y);
        tmp.makeScale(1, low ? KNEE_H : s.height, 1).setPosition(tx, this.baseY, ty);
        b.mesh.setMatrixAt(j, tmp);
      });
      b.mesh.instanceMatrix.needsUpdate = true;
      b.mesh.computeBoundingSphere();
    }
  }

  clear(): void {
    for (const b of this.batches) {
      this.group.remove(b.mesh);
      (b.mesh.material as THREE.Material).dispose();
      b.mesh.dispose();
    }
    this.batches = [];
  }
}

export type LevelRenderer = {
  readonly object: THREE.Object3D;
  /** Rebuild if the floor or its tiles changed; redo the cutaway if the player's tile moved. */
  update(view: RunView, playerTile: { x: number; y: number }): void;
  dispose(): void;
};

export function createLevel(b: Building): LevelRenderer {
  const object = new THREE.Group();
  const current = new Layer(1);
  const below = new Layer(BELOW_OPACITY);
  object.add(current.group, below.group);
  let builtKey = '';
  let cutKey = '';

  return {
    object,
    update(view, playerTile) {
      const floor = view.player.floor;
      const key = `${floor}:${view.tileChanges.length}`;
      if (key !== builtKey) {
        builtKey = key;
        cutKey = '';
        const f = b.floors[floor];
        current.build(currentTiles(b, view.tileChanges, floor), f?.width ?? 1, floorY(floor));
        const g = b.floors[floor - 1];
        if (g === undefined) below.clear();
        else below.build(currentTiles(b, view.tileChanges, floor - 1), g.width, floorY(floor - 1));
      }
      const ck = `${playerTile.x},${playerTile.y}`;
      if (ck !== cutKey) {
        cutKey = ck;
        current.layout(playerTile);
      }
    },
    dispose() {
      current.clear();
      below.clear();
    },
  };
}
