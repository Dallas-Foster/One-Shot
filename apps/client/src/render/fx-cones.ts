// Vision cone fans (docs/spec-client.md, Guards and cameras): flat, additive, semi-transparent fans
// on the floor — yellow in PATROL, orange SUSPICIOUS (and investigating), red ALERT, red-orange
// while searching. Camera cones are yellow and flash red after they raise the alarm.
import * as THREE from 'three';
import { GuardMode, SUB } from '@one-job/sim';
import { coneOutline, type Blocked } from './cone-geometry';
import { SLAB_H, floorY } from './level';

export const CONE_RAYS = 25;
export const CONE_OPACITY = 0.28;

export const CONE_COLORS: Readonly<Record<number, number>> = {
  [GuardMode.Patrol]: 0xffd84a,
  [GuardMode.Suspicious]: 0xff9a2a,
  [GuardMode.Investigate]: 0xff9a2a,
  [GuardMode.Alert]: 0xff2a22,
  [GuardMode.Search]: 0xff5a26,
};
export const CAMERA_CONE_COLOR = 0xffe27a;
export const CAMERA_ALARM_COLOR = 0xff2a22;

export class ConeFan {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshBasicMaterial;
  private readonly positions: Float32Array;
  private readonly geometry = new THREE.BufferGeometry();

  constructor(color: number) {
    this.positions = new Float32Array((CONE_RAYS + 1) * 3);
    const index: number[] = [];
    for (let i = 1; i < CONE_RAYS; i++) index.push(0, i + 1, i); // wound to face up
    this.geometry.setIndex(index);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: CONE_OPACITY,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  /** Lay the fan out from a viewer at (x, y) units on a floor. */
  set(
    floor: number,
    x: number,
    y: number,
    facing: number,
    range: number,
    halfAngle: number,
    blocked: Blocked,
  ): void {
    const ox = x / SUB;
    const oy = y / SUB;
    const pts = coneOutline(ox, oy, facing, range / SUB, halfAngle, CONE_RAYS, blocked);
    const h = floorY(floor) + SLAB_H + 0.02;
    this.positions.set([ox, h, oy], 0);
    for (let i = 0; i < CONE_RAYS; i++)
      this.positions.set([pts[i * 2] ?? ox, h, pts[i * 2 + 1] ?? oy], (i + 1) * 3);
    const attr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  /** Reach of the fan's furthest point from its origin, in tiles (tests). */
  reach(): number {
    let best = 0;
    for (let i = 1; i <= CONE_RAYS; i++) {
      best = Math.max(
        best,
        Math.hypot(
          (this.positions[i * 3] ?? 0) - (this.positions[0] ?? 0),
          (this.positions[i * 3 + 2] ?? 0) - (this.positions[2] ?? 0),
        ),
      );
    }
    return best;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** Grow a pool of fans to n, adding new ones to parent. */
export function growFans(pool: ConeFan[], n: number, parent: THREE.Object3D, color: number): void {
  while (pool.length < n) {
    const f = new ConeFan(color);
    pool.push(f);
    parent.add(f.mesh);
  }
}
