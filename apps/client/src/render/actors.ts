// Characters (docs/spec-client.md, Characters): the player, guards and police as low-poly GLB models
// with an AnimationMixer each. The clip comes from speed (guards, police) or the sim's gait (player),
// cross-faded on change. The player's mask is attached to the head bone by item id. Missing models
// fall back to placeholder cubes. Only actors on the player's floor are shown.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { GuardMode, type RunView } from '@one-job/sim';
import { lerpPose, type Pose } from '../game/interp';
import {
  CLIP_NAMES,
  clipForPlayer,
  clipForSpeed,
  smoothSpeed,
  speedOf,
  timeScaleFor,
  type ClipName,
} from './actor-anim';
import type { CharacterAsset, CharacterKind, GameAssets } from './assets';
import {
  CubeBody,
  GUARD_COLORS,
  PLAYER_COLOR,
  POLICE_COLOR,
  placeGroup,
  type ActorBody,
} from './cubes';
import { attachMask, pulseMask } from './masks';

const FADE_SECONDS = 0.15;

export class ModelBody implements ActorBody {
  readonly group = new THREE.Group();
  readonly model: THREE.Object3D;
  readonly mask: THREE.Object3D | null;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<ClipName, THREE.AnimationAction>();
  private current: ClipName | null = null;

  constructor(asset: CharacterAsset, masks?: ReadonlyMap<string, THREE.Object3D>, maskId?: string) {
    this.model = cloneSkinned(asset.scene);
    this.model.rotation.y = Math.PI / 2; // models face +z; facing 0 is +x
    this.group.add(this.model);
    this.mask =
      masks !== undefined && maskId !== undefined ? attachMask(this.model, masks, maskId) : null;
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const name of CLIP_NAMES) {
      const clip = asset.clips.find((c) => c.name === name);
      if (clip === undefined) continue;
      const action = this.mixer.clipAction(clip);
      if (name === 'caught') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(name, action);
    }
    this.play('idle', 1);
  }

  get clip(): ClipName | null {
    return this.current;
  }

  place(p: Pose): void {
    placeGroup(this.group, p);
  }

  play(clip: ClipName, timeScale: number): void {
    const next = this.actions.get(clip) ?? this.actions.get('idle');
    if (next === undefined) return;
    next.timeScale = timeScale;
    if (this.current === clip) return;
    const prev = this.current === null ? undefined : this.actions.get(this.current);
    next.reset().play();
    if (prev !== undefined && prev !== next) next.crossFadeFrom(prev, FADE_SECONDS, false);
    this.current = clip;
  }

  tick(dtSec: number, tSec: number): void {
    this.mixer.update(dtSec);
    if (this.mask !== null) pulseMask(this.mask, tSec);
  }

  tint(): void {}

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.mask?.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose();
    });
  }
}

type Tracked = { body: ActorBody; speed: number };

export type ActorRenderer = {
  readonly object: THREE.Object3D;
  /** The player's body (for tests and the camera). */
  readonly player: ActorBody;
  /** Pose and animate everyone; returns the player's interpolated pose for the camera. */
  update(prev: RunView, cur: RunView, alpha: number, dtMs: number): Pose;
  dispose(): void;
};

export type ActorOptions = { maskId: string };

function makeBody(assets: GameAssets, kind: CharacterKind, maskId?: string): ActorBody {
  const asset = assets.characters[kind];
  if (asset !== undefined)
    return new ModelBody(asset, kind === 'crew' ? assets.masks : undefined, maskId);
  if (kind === 'crew') return new CubeBody(PLAYER_COLOR, 0.6, 0.9);
  if (kind === 'police') return new CubeBody(POLICE_COLOR, 0.65, 1.1);
  return new CubeBody(GUARD_COLORS[GuardMode.Patrol] ?? 0xffffff, 0.6, 1);
}

type ActorView = { floor: number; x: number; y: number; facing: number };

export function createActors(assets: GameAssets, opts: ActorOptions): ActorRenderer {
  const object = new THREE.Group();
  const player: Tracked = { body: makeBody(assets, 'crew', opts.maskId), speed: 0 };
  object.add(player.body.group);
  const guards: Tracked[] = [];
  const police: Tracked[] = [];
  let time = 0;

  const sync = (
    pool: Tracked[],
    kind: CharacterKind,
    prev: readonly ActorView[],
    cur: readonly ActorView[],
    alpha: number,
    dtMs: number,
    floor: number,
    tint: (i: number) => number | null,
  ): void => {
    while (pool.length < cur.length) {
      const t = { body: makeBody(assets, kind), speed: 0 };
      pool.push(t);
      object.add(t.body.group);
    }
    pool.forEach((t, i) => {
      const v = cur[i];
      t.body.group.visible = v !== undefined && v.floor === floor;
      if (v === undefined || !t.body.group.visible) return;
      t.body.place(lerpPose(prev[i], v, alpha));
      t.speed = smoothSpeed(t.speed, speedOf(prev[i], v), dtMs);
      const clip = clipForSpeed(t.speed);
      t.body.play(clip, timeScaleFor(clip, t.speed));
      t.body.tick(dtMs / 1000, time);
      const c = tint(i);
      if (c !== null) t.body.tint(c);
    });
  };

  return {
    object,
    player: player.body,
    update(prev, cur, alpha, dtMs) {
      time += dtMs / 1000;
      const pose = lerpPose(prev.player, cur.player, alpha);
      player.body.place(pose);
      player.speed = smoothSpeed(player.speed, speedOf(prev.player, cur.player), dtMs);
      const clip = clipForPlayer(cur, player.speed);
      player.body.play(clip, timeScaleFor(clip, player.speed));
      player.body.tick(dtMs / 1000, time);
      const floor = cur.player.floor;
      sync(
        guards,
        'guard',
        prev.guards,
        cur.guards,
        alpha,
        dtMs,
        floor,
        (i) => GUARD_COLORS[cur.guards[i]?.mode ?? GuardMode.Patrol] ?? null,
      );
      sync(police, 'police', prev.police, cur.police, alpha, dtMs, floor, () => null);
      return pose;
    },
    dispose() {
      for (const t of [player, ...guards, ...police]) t.body.dispose();
    },
  };
}
