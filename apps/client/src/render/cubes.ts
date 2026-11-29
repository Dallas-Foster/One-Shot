// Placeholder actors until T12's models: a coloured cube with a nub showing facing for the player,
// guards (coloured by alert state), police and cameras. Positions are interpolated between views;
// only actors on the player's floor are shown.
import * as THREE from 'three';
import { GuardMode, SUB, type RunView } from '@one-job/sim';
import { lerpPose, type Pose } from '../game/interp';
import { SLAB_H, floorY } from './level';

export const PLAYER_COLOR = 0x4ade80;
export const POLICE_COLOR = 0x2f6bff;
export const CAMERA_COLOR = 0x2a2d33;
export const CAMERA_DISABLED_COLOR = 0x6fa8ff;

/** Guard body colour per GuardMode code. */
export const GUARD_COLORS: Readonly<Record<number, number>> = {
  [GuardMode.Patrol]: 0xe8d44d,
  [GuardMode.Suspicious]: 0xf39c32,
  [GuardMode.Investigate]: 0xf07a28,
  [GuardMode.Alert]: 0xe53935,
  [GuardMode.Search]: 0xb05cd6,
};

const body = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); // base on y = 0, centred in x/z
const nubGeometry = new THREE.BoxGeometry(1, 1, 1);
const nubMaterial = new THREE.MeshLambertMaterial({ color: 0x111111 });

class Cube {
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

  place(p: Pose, color?: number): void {
    this.group.position.set(p.x / SUB, floorY(p.floor) + SLAB_H, p.y / SUB);
    this.group.rotation.y = -THREE.MathUtils.degToRad(p.facing); // sim 90° = +z = south
    if (color !== undefined) this.material.color.setHex(color);
  }

  dispose(): void {
    this.material.dispose();
  }
}

type ActorView = { floor: number; x: number; y: number; facing: number };

export type ActorRenderer = {
  readonly object: THREE.Object3D;
  /** The player's interpolated pose, for the camera. */
  update(prev: RunView, cur: RunView, alpha: number): Pose;
  dispose(): void;
};

export function createActors(): ActorRenderer {
  const object = new THREE.Group();
  const player = new Cube(PLAYER_COLOR, 0.6, 0.9);
  object.add(player.group);
  const pools = { guards: [] as Cube[], police: [] as Cube[], cameras: [] as Cube[] };

  const sync = (
    pool: Cube[],
    prev: readonly ActorView[],
    cur: readonly ActorView[],
    alpha: number,
    floor: number,
    make: () => Cube,
    color: (i: number) => number | undefined,
  ): void => {
    while (pool.length < cur.length) {
      const c = make();
      pool.push(c);
      object.add(c.group);
    }
    pool.forEach((c, i) => {
      const v = cur[i];
      c.group.visible = v !== undefined && v.floor === floor;
      if (v === undefined || !c.group.visible) return;
      c.place(lerpPose(prev[i], v, alpha), color(i));
    });
  };

  return {
    object,
    update(prev, cur, alpha) {
      const pose = lerpPose(prev.player, cur.player, alpha);
      player.place(pose);
      const floor = cur.player.floor;
      sync(
        pools.guards,
        prev.guards,
        cur.guards,
        alpha,
        floor,
        () => new Cube(GUARD_COLORS[GuardMode.Patrol] ?? 0xffffff, 0.6, 1),
        (i) => GUARD_COLORS[cur.guards[i]?.mode ?? GuardMode.Patrol],
      );
      sync(
        pools.police,
        prev.police,
        cur.police,
        alpha,
        floor,
        () => new Cube(POLICE_COLOR, 0.65, 1.1),
        () => undefined,
      );
      const camPose = (c: RunView['cameras'][number]): ActorView => ({ ...c, facing: c.angle });
      sync(
        pools.cameras,
        prev.cameras.map(camPose),
        cur.cameras.map(camPose),
        alpha,
        floor,
        () => new Cube(CAMERA_COLOR, 0.35, 0.3, 1.0),
        (i) => (cur.cameras[i]?.disabled ? CAMERA_DISABLED_COLOR : CAMERA_COLOR),
      );
      return pose;
    },
    dispose() {
      player.dispose();
      for (const c of [...pools.guards, ...pools.police, ...pools.cameras]) c.dispose();
    },
  };
}
