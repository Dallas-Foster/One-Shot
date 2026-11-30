// Placeholder actor body: a coloured cube with a nub showing facing. Used when the GLB models are
// missing (docs: "use placeholder models if mine aren't in assets yet").
import * as THREE from 'three';
import { GuardMode, SUB } from '@one-job/sim';
import type { Pose } from '../game/interp';
import type { ClipName } from './actor-anim';
import { SLAB_H, floorY } from './level';

export const PLAYER_COLOR = 0x4ade80;
export const POLICE_COLOR = 0x2f6bff;
export const CAMERA_COLOR = 0x2a2d33;
export const CAMERA_DISABLED_COLOR = 0x6fa8ff;

/** Guard body colour per GuardMode code (placeholders only; models show state with cones). */
export const GUARD_COLORS: Readonly<Record<number, number>> = {
  [GuardMode.Patrol]: 0xe8d44d,
  [GuardMode.Suspicious]: 0xf39c32,
  [GuardMode.Investigate]: 0xf07a28,
  [GuardMode.Alert]: 0xe53935,
  [GuardMode.Search]: 0xb05cd6,
};

/** Anything that can stand in for a character. */
export interface ActorBody {
  readonly group: THREE.Group;
  place(p: Pose): void;
  play(clip: ClipName, timeScale: number): void;
  tick(dtSec: number, tSec: number): void;
  tint(color: number): void;
  dispose(): void;
}

/** World transform for a pose: sim x → +x, sim y → +z, facing 0 = +x, 90 = +z. */
export function placeGroup(group: THREE.Object3D, p: Pose): void {
  group.position.set(p.x / SUB, floorY(p.floor) + SLAB_H, p.y / SUB);
  group.rotation.y = -THREE.MathUtils.degToRad(p.facing);
}

const body = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); // base on y = 0
const nubGeometry = new THREE.BoxGeometry(1, 1, 1);
const nubMaterial = new THREE.MeshLambertMaterial({ color: 0x111111 });

export class CubeBody implements ActorBody {
  readonly group = new THREE.Group();
  private readonly material: THREE.MeshLambertMaterial;

  constructor(color: number, size: number, height: number, lift = 0) {
    this.material = new THREE.MeshLambertMaterial({ color });
    const b = new THREE.Mesh(body, this.material);
    b.scale.set(size, height, size);
    b.position.y = lift;
    const nub = new THREE.Mesh(nubGeometry, nubMaterial);
    nub.scale.set(size * 0.35, height * 0.25, size * 0.35);
    nub.position.set(size * 0.55, lift + height * 0.7, 0); // facing 0 = +x
    this.group.add(b, nub);
  }

  place(p: Pose): void {
    placeGroup(this.group, p);
  }

  play(): void {}

  tick(): void {}

  tint(color: number): void {
    this.material.color.setHex(color);
  }

  dispose(): void {
    this.material.dispose();
  }
}
