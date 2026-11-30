// Cursor tile highlight for gadget throws (docs/spec-client.md, Controls): white with no gadget
// selected, green when the selected gadget can reach the tile, red when it is out of range.
import * as THREE from 'three';
import type { RunView } from '@one-job/sim';
import { SLAB_H, floorY } from './level';

export const CURSOR_NEUTRAL = 0xffffff;
export const CURSOR_OK = 0x7dff7d;
export const CURSOR_BAD = 0xff4a4a;

export type CursorState = { tile: { x: number; y: number } | null; reach: boolean | null };

/** Highlight colour: reach null = no gadget selected. */
export function cursorColor(reach: boolean | null): number {
  return reach === null ? CURSOR_NEUTRAL : reach ? CURSOR_OK : CURSOR_BAD;
}

export type CursorRenderer = {
  readonly object: THREE.Object3D;
  readonly material: THREE.MeshBasicMaterial;
  update(view: RunView, cursor: CursorState): void;
  dispose(): void;
};

export function createCursor(): CursorRenderer {
  const geometry = new THREE.BoxGeometry(1, 0.02, 1).translate(0.5, 0.01, 0.5);
  const material = new THREE.MeshBasicMaterial({
    color: CURSOR_NEUTRAL,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 1;
  return {
    object: mesh,
    material,
    update(view, c) {
      mesh.visible = c.tile !== null;
      if (c.tile === null) return;
      mesh.position.set(c.tile.x, floorY(view.player.floor) + SLAB_H + 0.005, c.tile.y);
      material.color.setHex(cursorColor(c.reach));
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
