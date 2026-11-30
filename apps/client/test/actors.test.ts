// Actors: clip choice from speed/gait, the mixer on real models, masks on the head bone, fallbacks.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  Gait,
  InteractKind,
  RunStatus,
  SUB,
  TICK_HZ,
  createRun,
  getView,
  type RunView,
} from '@one-job/sim';
import {
  CLIP_NAMES,
  RUN_FROM,
  clipForPlayer,
  clipForSpeed,
  smoothSpeed,
  speedOf,
  timeScaleFor,
} from '../src/render/actor-anim';
import { ModelBody, createActors } from '../src/render/actors';
import { emptyAssets } from '../src/render/assets';
import { CubeBody } from '../src/render/cubes';
import { DEFAULT_MASK, MASK_IDS, attachMask, glowPulse } from '../src/render/masks';
import { building1 } from './helpers';
import { loadGlb, realAssets } from './glb';

const view = (): RunView =>
  getView(createRun(building1(), { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));
const perTick = (tilesPerSecond: number): number => (tilesPerSecond * SUB) / TICK_HZ;

describe('clip choice', () => {
  it('measures speed in tiles per second between views', () => {
    const a = { floor: 0, x: 0, y: 0 };
    expect(speedOf(a, { floor: 0, x: perTick(3), y: 0 })).toBeCloseTo(3);
    expect(speedOf(a, { floor: 1, x: 5000, y: 0 })).toBe(0);
    expect(speedOf(undefined, a)).toBe(0);
  });

  it('picks idle, sneak, walk and run from speed for guards and police', () => {
    expect(clipForSpeed(0)).toBe('idle');
    expect(clipForSpeed(0.8)).toBe('sneak');
    expect(clipForSpeed(1.8)).toBe('walk'); // patrol pace
    expect(clipForSpeed(4.2)).toBe('run'); // chase pace
    expect(clipForSpeed(RUN_FROM)).toBe('run');
  });

  it('uses the sim gait for the player, with interact and caught on top', () => {
    const v = view();
    const withGait = (gait: number): RunView => ({
      ...v,
      player: { ...v.player, gait: gait as RunView['player']['gait'] },
    });
    expect(clipForPlayer(withGait(Gait.Still), 0)).toBe('idle');
    expect(clipForPlayer(withGait(Gait.Sneak), 1.5)).toBe('sneak');
    expect(clipForPlayer(withGait(Gait.Walk), 1.4)).toBe('walk'); // loaded with bags: slow but walking
    expect(clipForPlayer(withGait(Gait.Run), 5)).toBe('run');
    const busy = {
      ...v,
      player: { ...v.player, interact: { kind: InteractKind.Door, progress: 3, total: 10 } },
    };
    expect(clipForPlayer(busy, 0)).toBe('interact');
    expect(clipForPlayer({ ...v, status: RunStatus.Caught }, 0)).toBe('caught');
  });

  it('scales playback to ground speed within limits', () => {
    expect(timeScaleFor('walk', 3)).toBeCloseTo(1);
    expect(timeScaleFor('walk', 1.5)).toBeCloseTo(0.5);
    expect(timeScaleFor('run', 50)).toBe(1.8);
    expect(timeScaleFor('idle', 3)).toBe(1);
  });

  it('smooths speed so one odd tick does not flip the clip', () => {
    expect(smoothSpeed(3, 0, 16)).toBeGreaterThan(2);
    expect(smoothSpeed(3, 0, 5000)).toBeCloseTo(0);
  });
});

describe('real character models', () => {
  for (const kind of ['crew', 'guard', 'police'] as const) {
    it(`${kind}.glb has a head bone and all six clips`, async () => {
      const g = await loadGlb(kind);
      expect(g.scene.getObjectByName('head')).toBeInstanceOf(THREE.Bone);
      expect(g.animations.map((a) => a.name).sort()).toEqual([...CLIP_NAMES].sort());
      let tris = 0;
      g.scene.traverse((o) => {
        if (o instanceof THREE.SkinnedMesh) tris += (o.geometry.index?.count ?? 0) / 3;
      });
      expect(tris).toBeGreaterThanOrEqual(1000);
      expect(tris).toBeLessThanOrEqual(3000);
    });
  }

  it('masks.glb holds every mask id', async () => {
    const g = await loadGlb('masks');
    expect(g.scene.children.map((c) => c.name)).toEqual([...MASK_IDS]);
  });

  it('a ModelBody animates: the walk clip moves the legs', async () => {
    const assets = await realAssets();
    const crew = assets.characters.crew;
    if (crew === undefined) throw new Error('no crew');
    const body = new ModelBody(crew, assets.masks, 'tiger');
    const thigh = body.model.getObjectByName('thigh_L');
    body.play('walk', 1);
    body.tick(0.2, 0.2);
    const q1 = thigh?.quaternion.clone();
    body.tick(0.25, 0.45);
    expect(body.clip).toBe('walk');
    expect(q1?.angleTo(thigh?.quaternion ?? new THREE.Quaternion())).toBeGreaterThan(0.05);
  });

  it('attaches the equipped mask to the head bone, falling back to the default', async () => {
    const assets = await realAssets();
    const crew = assets.characters.crew;
    if (crew === undefined) throw new Error('no crew');
    const tiger = new ModelBody(crew, assets.masks, 'tiger');
    expect(tiger.mask?.parent?.name).toBe('head');
    expect(tiger.mask?.name).toBe('mask:tiger');
    const unknown = new ModelBody(crew, assets.masks, 'not-a-mask');
    expect(unknown.mask?.name).toBe(`mask:${DEFAULT_MASK}`);
    const rare = new ModelBody(crew, assets.masks, 'neon-oni');
    expect(rare.mask?.userData.rare).toBe(true);
  });
});

describe('createActors', () => {
  it('falls back to cubes without models', () => {
    const actors = createActors(emptyAssets(), { maskId: DEFAULT_MASK });
    expect(actors.player).toBeInstanceOf(CubeBody);
    const v = view();
    const pose = actors.update(v, v, 1, 16);
    expect(pose.x).toBe(v.player.x);
  });

  it('shows only guards on the player floor and runs them when they chase', async () => {
    const actors = createActors(await realAssets(), { maskId: 'clown' });
    expect(actors.player).toBeInstanceOf(ModelBody);
    const v = view();
    const g0 = v.guards[0];
    if (g0 === undefined) throw new Error('no guards');
    const moved: RunView = {
      ...v,
      guards: v.guards.map((g, i) => (i === 0 ? { ...g, x: g.x + perTick(4.2) } : g)),
    };
    for (let f = 0; f < 30; f++) actors.update(v, moved, 1, 33);
    const bodies = actors.object.children.filter((c) => c !== actors.player.group);
    const visible = bodies.filter((c) => c.visible).length;
    expect(visible).toBe(v.guards.filter((g) => g.floor === v.player.floor).length);
  });

  it('glowPulse breathes between 0.75 and 1.25', () => {
    for (let t = 0; t < 3; t += 0.1) {
      expect(glowPulse(t)).toBeGreaterThanOrEqual(0.75);
      expect(glowPulse(t)).toBeLessThanOrEqual(1.25);
    }
  });

  it('attachMask returns null for a model without a head bone', () => {
    expect(
      attachMask(new THREE.Group(), new Map([[DEFAULT_MASK, new THREE.Group()]]), DEFAULT_MASK),
    ).toBeNull();
  });
});
