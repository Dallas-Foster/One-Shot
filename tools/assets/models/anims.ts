// Procedural keyframed clips for the shared rig: idle, walk, run, sneak, interact, caught.
// Each clip is a pose function of phase t in [0, 1); looping clips sample t = 0 again at the end
// so they loop seamlessly. Angles are degrees. With the character facing +z, a positive x
// rotation swings a limb backwards and a negative one forwards.
import type { Channel } from '../lib/glb';
import { quatFromEuler, type V3 } from '../lib/mat';
import { BONES, boneIndex } from './rig';

export type Pose = { rot: Partial<Record<string, V3>>; hips?: V3 };

export type ClipDef = {
  name: string;
  seconds: number;
  loop: boolean;
  keys: number;
  /** Speed in tiles per second at which the clip's feet do not slide (0 for in-place clips). */
  tilesPerSecond: number;
  pose(t: number): Pose;
};

const TAU = Math.PI * 2;
const sin = (t: number, phase = 0): number => Math.sin(TAU * t + phase);
const cos = (t: number, phase = 0): number => Math.cos(TAU * t + phase);
const pos = (v: number): number => Math.max(0, v);
const ARMS_DOWN = 6; // arms hang slightly away from the body

function gait(
  t: number,
  o: {
    thigh: number;
    knee: number;
    arm: number;
    elbow: number;
    lean: number;
    bob: number;
    drop: number;
    kneeBase: number;
    thighBase: number;
  },
): Pose {
  const s = sin(t);
  const c = cos(t);
  return {
    hips: [0, -o.drop + o.bob * Math.abs(cos(t * 2)), 0],
    rot: {
      spine: [o.lean, 4 * s, 0],
      chest: [o.lean * 0.4, 5 * s, 0],
      head: [-o.lean * 1.1, -6 * s, 0],
      thigh_L: [o.thighBase - o.thigh * s, 0, 0],
      thigh_R: [o.thighBase + o.thigh * s, 0, 0],
      shin_L: [o.kneeBase + o.knee * pos(c), 0, 0],
      shin_R: [o.kneeBase + o.knee * pos(-c), 0, 0],
      foot_L: [-o.kneeBase * 0.5 - 10 * pos(-s), 0, 0],
      foot_R: [-o.kneeBase * 0.5 - 10 * pos(s), 0, 0],
      upperArm_L: [o.arm * s, 0, ARMS_DOWN],
      upperArm_R: [-o.arm * s, 0, -ARMS_DOWN],
      foreArm_L: [-o.elbow - 10 * pos(-s), 0, 0],
      foreArm_R: [-o.elbow - 10 * pos(s), 0, 0],
    },
  };
}

export const CLIPS: readonly ClipDef[] = [
  {
    name: 'idle',
    seconds: 2.4,
    loop: true,
    keys: 12,
    tilesPerSecond: 0,
    pose: (t) => ({
      hips: [0, -0.004 * pos(sin(t)), 0],
      rot: {
        spine: [1.5 * sin(t), 0, 0],
        chest: [-2 * sin(t), 0, 0],
        head: [2 * sin(t, 1), 6 * sin(t * 1), 0],
        upperArm_L: [2 * sin(t), 0, ARMS_DOWN + 1.5 * sin(t)],
        upperArm_R: [2 * sin(t), 0, -ARMS_DOWN - 1.5 * sin(t)],
        foreArm_L: [-8, 0, 0],
        foreArm_R: [-8, 0, 0],
      },
    }),
  },
  {
    name: 'walk',
    seconds: 0.9,
    loop: true,
    keys: 16,
    tilesPerSecond: 3,
    pose: (t) =>
      gait(t, {
        thigh: 26,
        knee: 40,
        arm: 22,
        elbow: 12,
        lean: -3,
        bob: 0.012,
        drop: 0.004,
        kneeBase: 4,
        thighBase: 0,
      }),
  },
  {
    name: 'run',
    seconds: 0.6,
    loop: true,
    keys: 16,
    tilesPerSecond: 5,
    pose: (t) =>
      gait(t, {
        thigh: 44,
        knee: 85,
        arm: 48,
        elbow: 70,
        lean: -12,
        bob: 0.03,
        drop: 0.012,
        kneeBase: 10,
        thighBase: -8,
      }),
  },
  {
    name: 'sneak',
    seconds: 1.2,
    loop: true,
    keys: 16,
    tilesPerSecond: 1.5,
    pose: (t) => {
      const p = gait(t, {
        thigh: 18,
        knee: 24,
        arm: 8,
        elbow: 55,
        lean: -22,
        bob: 0.008,
        drop: 0.085,
        kneeBase: 48,
        thighBase: -32,
      });
      p.rot.upperArm_L = [-30 + 8 * sin(t), 0, 14];
      p.rot.upperArm_R = [-30 - 8 * sin(t), 0, -14];
      return p;
    },
  },
  {
    name: 'interact',
    seconds: 1.0,
    loop: true,
    keys: 12,
    tilesPerSecond: 0,
    pose: (t) => ({
      hips: [0, -0.02, 0],
      rot: {
        spine: [-10, 0, 0],
        chest: [-6, 3 * sin(t), 0],
        head: [10, 0, 0],
        thigh_L: [-8, 0, 0],
        thigh_R: [-8, 0, 0],
        shin_L: [16, 0, 0],
        shin_R: [16, 0, 0],
        upperArm_L: [-62 + 6 * sin(t), 0, -8],
        upperArm_R: [-62 - 6 * sin(t), 0, 8],
        foreArm_L: [-38 - 10 * pos(sin(t * 2)), 0, 0],
        foreArm_R: [-38 - 10 * pos(-sin(t * 2)), 0, 0],
        hand_L: [10 * sin(t * 2), 0, 0],
        hand_R: [-10 * sin(t * 2), 0, 0],
      },
    }),
  },
  {
    name: 'caught',
    seconds: 1.2,
    loop: false,
    keys: 12,
    tilesPerSecond: 0,
    pose: (t) => {
      const k = Math.min(1, t * 1.6); // reach the pose, then hold it
      const e = k * k * (3 - 2 * k);
      return {
        hips: [0, -0.14 * e, -0.02 * e],
        rot: {
          spine: [8 * e, 0, 0],
          head: [24 * e, 0, 0],
          thigh_L: [-70 * e, 0, 4 * e],
          thigh_R: [-20 * e, 0, -4 * e],
          shin_L: [80 * e, 0, 0],
          shin_R: [100 * e, 0, 0],
          upperArm_L: [-10 * e, 0, ARMS_DOWN + 150 * e],
          upperArm_R: [-10 * e, 0, -ARMS_DOWN - 150 * e],
          foreArm_L: [0, 0, 60 * e],
          foreArm_R: [0, 0, -60 * e],
        },
      };
    },
  },
];

/** glTF channels for one clip: a rotation track for every bone, plus a hips translation track. */
export function clipChannels(clip: ClipDef, joints: readonly number[]): Channel[] {
  const n = clip.loop ? clip.keys + 1 : clip.keys;
  const times: number[] = [];
  const poses: Pose[] = [];
  for (let k = 0; k < n; k++) {
    const t = clip.loop ? k / clip.keys : k / (clip.keys - 1);
    times.push(Math.round(t * clip.seconds * 1e4) / 1e4);
    poses.push(clip.pose(clip.loop ? t % 1 : t));
  }
  const out: Channel[] = BONES.map((b, i) => ({
    node: joints[i] ?? 0,
    path: 'rotation' as const,
    times,
    values: poses.flatMap((p) => {
      const r = p.rot[b.name] ?? [0, 0, 0];
      return quatFromEuler(r[0], r[1], r[2]).map((v) => Math.round(v * 1e5) / 1e5);
    }),
  }));
  const hips = BONES[boneIndex('hips')];
  const rest = hips === undefined ? [0, 0.48, 0] : [hips.at[0], hips.at[1], hips.at[2]];
  out.push({
    node: joints[boneIndex('hips')] ?? 0,
    path: 'translation',
    times,
    values: poses.flatMap((p) => {
      const h = p.hips ?? [0, 0, 0];
      return [(rest[0] ?? 0) + h[0], (rest[1] ?? 0) + h[1], (rest[2] ?? 0) + h[2]].map(
        (v) => Math.round(v * 1e5) / 1e5,
      );
    }),
  });
  return out;
}
