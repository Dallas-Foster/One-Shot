// Furniture and street dressing (the building's `decor`, packages/shared/src/decor.ts): desks,
// shelves, counters, crates, parked vans… Solid pieces stand on Cover tiles; bare cover tiles get
// a crate. Each floor is built once as one InstancedMesh per (kind, model part), so a furnished
// floor costs a few dozen draw calls; only the player's floor is shown. Every piece takes the
// baked room light of its tile, and tall pieces between the camera and the player drop to knee
// height like the walls. Placeholder boxes stand in when the kit models are not loaded.
import * as THREE from 'three';
import {
  DECOR,
  DEFAULT_COVER,
  footprintSize,
  isDecorKind,
  type DecorDef,
} from '@one-job/shared/decor';
import { Tile, type Building } from '@one-job/sim';
import type { GameAssets } from './assets';
import type { FloorInfo } from './floor-info';
import { KNEE_H, SLAB_H, floorY, isCutaway } from './level';

/** Pieces taller than this drop in the cutaway. */
export const TALL_DECOR_H = 0.8;
const PLACEHOLDER_COLOR = 0x8a6a48;

type Part = {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  local: THREE.Matrix4;
};
type Model = { parts: Part[]; height: number };
type Item = { x: number; y: number; rot: number; def: DecorDef; tile: number };
type Batch = { mesh: THREE.InstancedMesh; local: THREE.Matrix4; items: Item[]; tall: boolean };

const placeholderGeometry = new THREE.BoxGeometry(0.8, 0.6, 0.8).translate(0, 0.3, 0);

/** Everything on one floor: its decor, then a default crate on every bare cover tile. */
export function floorItems(b: Building, floor: number): Item[] {
  const f = b.floors[floor];
  if (f === undefined) return [];
  const covered = new Set<number>();
  const items: Item[] = [];
  for (const d of b.decor ?? []) {
    if (d.floor !== floor || !isDecorKind(d.kind)) continue;
    const def = DECOR[d.kind];
    const [w, h] = footprintSize(def, d.rot);
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) if (def.solid) covered.add((d.y + dy) * f.width + d.x + dx);
    items.push({ x: d.x, y: d.y, rot: d.rot, def, tile: d.y * f.width + d.x });
  }
  f.tiles.forEach((t, i) => {
    if (t !== Tile.Cover || covered.has(i)) return;
    const x = i % f.width;
    const y = Math.trunc(i / f.width);
    items.push({ x, y, rot: 0, def: DECOR[DEFAULT_COVER], tile: i });
  });
  return items;
}

/** World transform for an item: centred on its footprint, turned (rot 90 = front to the west). */
export function itemMatrix(
  it: Pick<Item, 'x' | 'y' | 'rot' | 'def'>,
  baseY: number,
  out: THREE.Matrix4,
  squash = 1,
): THREE.Matrix4 {
  const [w, h] = footprintSize(it.def, it.rot);
  const q = new THREE.Quaternion().setFromAxisAngle(UP, THREE.MathUtils.degToRad(-it.rot));
  return out.compose(
    new THREE.Vector3(it.x + w / 2, baseY, it.y + h / 2),
    q,
    new THREE.Vector3(1, squash, 1),
  );
}
const UP = new THREE.Vector3(0, 1, 0);

function modelOf(
  def: DecorDef,
  assets: GameAssets,
  cache: Map<string, Model | null>,
): Model | null {
  const key = `${def.source}/${def.model}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  const src = (def.source === 'kit' ? assets.kit : assets.vehicles).get(def.model);
  let model: Model | null = null;
  if (src !== undefined) {
    src.updateMatrixWorld(true);
    const inv = src.matrixWorld.clone().invert();
    const parts: Part[] = [];
    src.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o instanceof THREE.SkinnedMesh) return;
      parts.push({
        geometry: o.geometry,
        material: o.material,
        local: inv.clone().multiply(o.matrixWorld),
      });
    });
    const size = new THREE.Box3().setFromObject(src).getSize(new THREE.Vector3());
    model = { parts, height: size.y };
  }
  cache.set(key, model);
  return model;
}

export type DecorRenderer = {
  readonly object: THREE.Object3D;
  /** Show the player's floor (built on first visit) and redo the cutaway when their tile moves. */
  update(floor: number, playerTile: { x: number; y: number }): void;
  /** Draw calls the shown floor adds (one per batch). */
  readonly batches: number;
  dispose(): void;
};

export function createDecor(
  b: Building,
  assets: GameAssets,
  infoOf: (floor: number) => FloorInfo | null,
): DecorRenderer {
  const object = new THREE.Group();
  const floors = new Map<number, { group: THREE.Group; batches: Batch[] }>();
  const models = new Map<string, Model | null>();
  const owned: THREE.Material[] = [];
  const tmp = new THREE.Matrix4();
  const world = new THREE.Matrix4();
  const tint = new THREE.Color();
  let shown = -1;
  let cutKey = '';

  const build = (floor: number): { group: THREE.Group; batches: Batch[] } => {
    const group = new THREE.Group();
    const batches: Batch[] = [];
    const info = infoOf(floor);
    const byModel = new Map<string, Item[]>();
    for (const it of floorItems(b, floor)) {
      const key = `${it.def.source}/${it.def.model}`;
      const list = byModel.get(key);
      if (list === undefined) byModel.set(key, [it]);
      else list.push(it);
    }
    for (const items of byModel.values()) {
      const def = items[0]?.def;
      if (def === undefined) continue;
      const model = modelOf(def, assets, models);
      if (model === null && !def.solid) continue; // nothing to show for a missing small piece
      const parts: Part[] = model?.parts ?? [
        {
          geometry: placeholderGeometry,
          material: placeholderMaterial(owned),
          local: new THREE.Matrix4(),
        },
      ];
      const tall = (model?.height ?? 0.6) > TALL_DECOR_H;
      for (const p of parts) {
        const mesh = new THREE.InstancedMesh(p.geometry, p.material, items.length);
        items.forEach((it, j) => {
          const k = it.tile * 3;
          const l = info?.light;
          mesh.setColorAt(j, tint.setRGB(l?.[k] ?? 1, l?.[k + 1] ?? 1, l?.[k + 2] ?? 1));
        });
        batches.push({ mesh, local: p.local, items, tall });
        group.add(mesh);
      }
    }
    layout(batches, floor, null);
    object.add(group);
    return { group, batches };
  };

  const layout = (batches: Batch[], floor: number, cut: { x: number; y: number } | null): void => {
    const baseY = floorY(floor) + SLAB_H;
    for (const bt of batches) {
      bt.items.forEach((it, j) => {
        const low = bt.tall && cut !== null && isCutaway(it.x, it.y, cut.x, cut.y);
        itemMatrix(it, baseY, world, low ? KNEE_H : 1);
        bt.mesh.setMatrixAt(j, tmp.multiplyMatrices(world, bt.local));
      });
      bt.mesh.instanceMatrix.needsUpdate = true;
      bt.mesh.computeBoundingSphere();
    }
  };

  return {
    object,
    update(floor, playerTile) {
      if (floor !== shown) {
        shown = floor;
        cutKey = '';
        if (!floors.has(floor)) floors.set(floor, build(floor));
        for (const [f, entry] of floors) entry.group.visible = f === floor;
      }
      const key = `${playerTile.x},${playerTile.y}`;
      const entry = floors.get(floor);
      if (key === cutKey || entry === undefined) return;
      cutKey = key;
      layout(entry.batches, floor, playerTile);
    },
    get batches() {
      return floors.get(shown)?.batches.length ?? 0;
    },
    dispose() {
      for (const entry of floors.values()) for (const bt of entry.batches) bt.mesh.dispose();
      for (const m of owned) m.dispose();
      floors.clear();
    },
  };
}

function placeholderMaterial(owned: THREE.Material[]): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ color: PLACEHOLDER_COLOR });
  owned.push(m);
  return m;
}
