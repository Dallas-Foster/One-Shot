// Shared humanoid skeleton for the crew member, guard and police officer. Model space: y up, the
// character faces +z, its left is +x, feet on y = 0, about 1 unit tall (one tile is one unit).
// Bones carry only translations in the bind pose, so inverse bind matrices are pure translations.
import { GltfDoc } from '../lib/glb';
import { translate, type Mat4, type V3 } from '../lib/mat';

export type BoneDef = { name: string; parent: string | null; at: V3 };

export const BONES: readonly BoneDef[] = [
  { name: 'root', parent: null, at: [0, 0, 0] },
  { name: 'hips', parent: 'root', at: [0, 0.48, 0] },
  { name: 'spine', parent: 'hips', at: [0, 0.56, 0] },
  { name: 'chest', parent: 'spine', at: [0, 0.66, 0] },
  { name: 'neck', parent: 'chest', at: [0, 0.79, 0] },
  { name: 'head', parent: 'neck', at: [0, 0.83, 0] },
  { name: 'upperArm_L', parent: 'chest', at: [0.125, 0.77, 0] },
  { name: 'foreArm_L', parent: 'upperArm_L', at: [0.135, 0.62, 0] },
  { name: 'hand_L', parent: 'foreArm_L', at: [0.14, 0.485, 0] },
  { name: 'upperArm_R', parent: 'chest', at: [-0.125, 0.77, 0] },
  { name: 'foreArm_R', parent: 'upperArm_R', at: [-0.135, 0.62, 0] },
  { name: 'hand_R', parent: 'foreArm_R', at: [-0.14, 0.485, 0] },
  { name: 'thigh_L', parent: 'hips', at: [0.062, 0.47, 0] },
  { name: 'shin_L', parent: 'thigh_L', at: [0.064, 0.26, 0] },
  { name: 'foot_L', parent: 'shin_L', at: [0.066, 0.055, 0] },
  { name: 'thigh_R', parent: 'hips', at: [-0.062, 0.47, 0] },
  { name: 'shin_R', parent: 'thigh_R', at: [-0.064, 0.26, 0] },
  { name: 'foot_R', parent: 'shin_R', at: [-0.066, 0.055, 0] },
];

export type BoneName = (typeof BONES)[number]['name'];

export function boneIndex(name: string): number {
  const i = BONES.findIndex((b) => b.name === name);
  if (i < 0) throw new Error(`unknown bone ${name}`);
  return i;
}

export function boneAt(name: string): V3 {
  return BONES[boneIndex(name)]?.at ?? [0, 0, 0];
}

/** Bone position relative to its parent (the node translation in the bind pose). */
export function localAt(b: BoneDef): V3 {
  const p = b.parent === null ? ([0, 0, 0] as V3) : boneAt(b.parent);
  return [b.at[0] - p[0], b.at[1] - p[1], b.at[2] - p[2]];
}

/** Add the skeleton's nodes; returns node indices in BONES order (the skin's joint order). */
export function addSkeleton(doc: GltfDoc): { joints: number[]; inverseBind: Mat4[] } {
  const joints = BONES.map((b) => doc.addNode({ name: b.name, translation: localAt(b) }));
  BONES.forEach((b, i) => {
    const kids = BONES.flatMap((c, j) => (c.parent === b.name ? [joints[j] ?? 0] : []));
    doc.setChildren(joints[i] ?? 0, kids);
  });
  const inverseBind = BONES.map((b) => translate(-b.at[0], -b.at[1], -b.at[2]));
  return { joints, inverseBind };
}
