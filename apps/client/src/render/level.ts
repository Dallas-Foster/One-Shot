// Level geometry (docs/spec-client.md, Rendering → Level): one InstancedMesh per tile type for the
// player's floor, plus the floor below at 30% opacity. Walls between the camera and the player
// drop to knee height. Each instance carries its tile's baked room light (room-light.ts). Cover
// tiles draw as floor (decor.ts stands the furniture on them), outdoor ground (the street, the
// yard) as concrete, and walls with nothing open around them are left out (floor-info.ts).
// World space: 1 tile = 1 unit, sim x → +x, sim y → +z, floor f at y = f × STOREY.
import * as THREE from 'three';
import { Tile, type Building, type RunView } from '@one-job/sim';
import { floorInfoCache, type FloorInfo } from './floor-info';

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

/** Style key for outdoor ground (not a sim tile code). */
export const OUTDOOR = 100;

/** Placeholder look per style key (tile codes, plus OUTDOOR). Tall tiles take part in the cutaway. */
export const TILE_STYLE: Readonly<Record<number, TileStyle>> = {
  [Tile.Floor]: style(0x4f545c, SLAB_H, false),
  [OUTDOOR]: style(0x3a3d42, SLAB_H, false),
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

/** Emissive colour of keycard doors: readable in any room light. */
export const KEYCARD_DOOR_GLOW: Readonly<Record<number, number>> = {
  [Tile.RedDoor]: 0x5a120c,
  [Tile.BlueDoor]: 0x0f2466,
};

/** Texture (from public/assets/textures) and the tint it is drawn with, per tile code. */
export const TILE_TEXTURE: Readonly<Record<number, { name: string; tint: number }>> = {
  [Tile.Floor]: { name: 'floor', tint: 0x9a968e },
  [Tile.Wall]: { name: 'wall', tint: 0xf2ece0 },
  [Tile.Glass]: { name: 'glass', tint: 0xffffff },
  [Tile.Door]: { name: 'wood', tint: 0xffffff },
  // Keycard doors are painted metal that glows faintly in its colour, so the sodium and teal room
  // light never turns them into plain brown doors (KEYCARD_DOOR_GLOW).
  [Tile.RedDoor]: { name: 'metal', tint: 0xff5a48 },
  [Tile.BlueDoor]: { name: 'metal', tint: 0x5a8cff },
  [Tile.StairsUp]: { name: 'concrete', tint: 0xf0dc80 },
  [Tile.StairsDown]: { name: 'concrete', tint: 0xb8a8e0 },
  [Tile.VaultWall]: { name: 'metal', tint: 0x9aa0aa },
  [Tile.OpenDoor]: { name: 'wood', tint: 0x8a6a4a },
  [OUTDOOR]: { name: 'concrete', tint: 0x7a7b82 },
};

/** Style key for a tile: cover draws as the floor under the furniture; outdoor floor as ground. */
export function surfaceKey(code: number, outdoor: boolean): number {
  const key = code === Tile.Cover ? Tile.Floor : code;
  return outdoor && key === Tile.Floor ? OUTDOOR : key;
}

/** Drawn tile indices grouped by style key, in row-major order. */
export function groupSurfaces(
  tiles: readonly number[],
  info: FloorInfo | null,
): Map<number, number[]> {
  const groups = new Map<number, number[]>();
  tiles.forEach((code, i) => {
    if (info !== null && info.drawn[i] !== 1) return;
    const key = surfaceKey(code, info?.outdoor[i] === 1);
    const list = groups.get(key);
    if (list === undefined) groups.set(key, [i]);
    else list.push(i);
  });
  return groups;
}

export type LevelOptions = {
  /** Loaded textures by name; tiles without one keep their flat placeholder colour. */
  textures?: ReadonlyMap<string, THREE.Texture>;
  /** Tiles drawn by something else (the vault set piece stands in for its door tile). */
  hidden?: readonly { floor: number; x: number; y: number }[];
  /** Shared per-floor info (floor-info.ts); made here if not given. */
  floorInfo?: (floor: number) => FloorInfo | null;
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
const tint = new THREE.Color();

type Batch = { code: number; mesh: THREE.InstancedMesh; cells: number[] };

/** One floor's worth of instanced meshes. */
class Layer {
  readonly group = new THREE.Group();
  private batches: Batch[] = [];
  private width = 1;
  private baseY = 0;

  constructor(
    private readonly opacity: number,
    private readonly opts: LevelOptions,
  ) {}

  /** info: baked light, outdoor and drawn tiles (floor-info.ts), or null to draw everything flat. */
  build(
    tiles: readonly number[],
    width: number,
    baseY: number,
    floor: number,
    info: FloorInfo | null,
  ): void {
    const light = info?.light ?? null;
    this.clear();
    this.width = width;
    this.baseY = baseY;
    const hidden = new Set(
      (this.opts.hidden ?? []).filter((h) => h.floor === floor).map((h) => h.y * width + h.x),
    );
    for (const [code, all] of groupSurfaces(tiles, info)) {
      const s = TILE_STYLE[code];
      const cells = s?.tall === true ? all.filter((c) => !hidden.has(c)) : all;
      if (s === undefined || cells.length === 0) continue;
      const alpha = s.opacity * this.opacity;
      const tex = TILE_TEXTURE[code];
      const map = tex === undefined ? undefined : this.opts.textures?.get(tex.name);
      const material = new THREE.MeshLambertMaterial({
        map: map ?? null,
        color: map === undefined || tex === undefined ? s.color : tex.tint,
        emissive: KEYCARD_DOOR_GLOW[code] ?? 0x000000,
        transparent: alpha < 1,
        opacity: alpha,
        depthWrite: alpha >= 1,
      });
      const mesh = new THREE.InstancedMesh(box, material, cells.length);
      if (light !== null) {
        cells.forEach((cell, j) => {
          const k = cell * 3;
          mesh.setColorAt(j, tint.setRGB(light[k] ?? 1, light[k + 1] ?? 1, light[k + 2] ?? 1));
        });
      }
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

export function createLevel(b: Building, opts: LevelOptions = {}): LevelRenderer {
  const object = new THREE.Group();
  const current = new Layer(1, opts);
  const below = new Layer(BELOW_OPACITY, opts);
  object.add(current.group, below.group);
  let builtKey = '';
  let cutKey = '';
  const infoOf = opts.floorInfo ?? floorInfoCache(b);

  return {
    object,
    update(view, playerTile) {
      const floor = view.player.floor;
      const key = `${floor}:${view.tileChanges.length}`;
      if (key !== builtKey) {
        builtKey = key;
        cutKey = '';
        const f = b.floors[floor];
        current.build(
          currentTiles(b, view.tileChanges, floor),
          f?.width ?? 1,
          floorY(floor),
          floor,
          infoOf(floor),
        );
        const g = b.floors[floor - 1];
        if (g === undefined) below.clear();
        else
          below.build(
            currentTiles(b, view.tileChanges, floor - 1),
            g.width,
            floorY(floor - 1),
            floor - 1,
            infoOf(floor - 1),
          );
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
