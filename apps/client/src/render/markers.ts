// Placeholder markers for static things the player needs to find: loot, keycards, exits and the
// vault door, plus the cursor tile highlight for gadget throws. Only the player's floor is shown.
import * as THREE from 'three';
import type { Building, LootType, RunView } from '@one-job/sim';
import { SLAB_H, WALL_H, floorY } from './level';

export const LOOT_COLORS: Readonly<Record<LootType, number>> = {
  cash: 0x5fbf5f,
  bonds: 0xe6dcb0,
  gold: 0xffc83a,
};
export const CURSOR_NEUTRAL = 0xffffff;
export const CURSOR_OK = 0x7dff7d;
export const CURSOR_BAD = 0xff4a4a;

const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

type Marker = { mesh: THREE.Mesh; floor: number };

function marker(
  color: number,
  floor: number,
  tx: number,
  ty: number,
  size: [number, number, number],
  lift: number,
  basic = false,
): Marker {
  const material = basic
    ? new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6 })
    : new THREE.MeshLambertMaterial({ color });
  const mesh = new THREE.Mesh(cube, material);
  mesh.scale.set(...size);
  mesh.position.set(tx + 0.5, floorY(floor) + lift, ty + 0.5);
  return { mesh, floor };
}

export type CursorState = { tile: { x: number; y: number } | null; reach: boolean | null };

export type MarkerRenderer = {
  readonly object: THREE.Object3D;
  /** reach: null = no gadget selected, else whether the cursor tile is a valid throw. */
  update(view: RunView, cursor: CursorState): void;
  dispose(): void;
};

export function createMarkers(b: Building): MarkerRenderer {
  const object = new THREE.Group();
  const loot = b.loot.map((l) =>
    marker(LOOT_COLORS[l.type], l.floor, l.x, l.y, [0.4, 0.3, 0.4], SLAB_H),
  );
  const keycards = b.keycards.map((k) =>
    marker(k.color === 'red' ? 0xff3b30 : 0x3b82ff, k.floor, k.x, k.y, [0.3, 0.08, 0.2], SLAB_H),
  );
  const exits = b.exits.map((e) =>
    marker(0x22ff88, e.floor, e.x, e.y, [0.9, 0.04, 0.9], SLAB_H, true),
  );
  const v = b.vault;
  const vault = marker(0xffd23f, v.floor, v.doorX, v.doorY, [0.8, 0.08, 0.8], WALL_H + 0.05, true);
  const all = [...loot, ...keycards, ...exits, vault];
  for (const m of all) object.add(m.mesh);

  const cursorMaterial = new THREE.MeshBasicMaterial({
    color: CURSOR_NEUTRAL,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const cursor = new THREE.Mesh(cube, cursorMaterial);
  cursor.scale.set(1, 0.02, 1);
  object.add(cursor);

  return {
    object,
    update(view, c) {
      const floor = view.player.floor;
      for (const m of all) m.mesh.visible = m.floor === floor;
      loot.forEach((m, i) => (m.mesh.visible &&= view.lootTaken[i] !== true));
      keycards.forEach((m, i) => (m.mesh.visible &&= view.keycardTaken[i] !== true));
      vault.mesh.visible &&= !view.vault.open;

      cursor.visible = c.tile !== null;
      if (c.tile !== null) {
        cursor.position.set(c.tile.x + 0.5, floorY(floor) + SLAB_H + 0.01, c.tile.y + 0.5);
        cursorMaterial.color.setHex(
          c.reach === null ? CURSOR_NEUTRAL : c.reach ? CURSOR_OK : CURSOR_BAD,
        );
      }
    },
    dispose() {
      for (const m of all) (m.mesh.material as THREE.Material).dispose();
      cursorMaterial.dispose();
    },
  };
}
