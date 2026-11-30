// Masks: a separate mesh attached to the character's head bone, picked by the equipped cosmetic's
// item id (docs/spec-client.md, Characters). Rare masks pulse their emissive glow.
import * as THREE from 'three';
import { ownMaterials } from './materials';

export const DEFAULT_MASK = 'balaclava';

/** Item ids of the 13 masks in masks.glb (the shop catalog uses the same slugs). */
export const MASK_IDS: readonly string[] = [
  'balaclava',
  'hockey',
  'paper-bag',
  'clown',
  'welder',
  'chrome-skull',
  'tiger',
  'astronaut',
  'disco',
  'ghost',
  'gold-bar',
  'neon-oni',
  'mirror',
];

export const HEAD_BONE = 'head';

/**
 * Clone mask `id` (or the default if it is unknown) onto the model's head bone. Returns the mask,
 * or null if the model has no head bone or no masks are loaded.
 */
export function attachMask(
  model: THREE.Object3D,
  masks: ReadonlyMap<string, THREE.Object3D>,
  id: string,
): THREE.Object3D | null {
  const head = model.getObjectByName(HEAD_BONE);
  const src = masks.get(id) ?? masks.get(DEFAULT_MASK);
  if (head === undefined || src === undefined) return null;
  const mask = src.clone();
  ownMaterials(mask);
  mask.position.set(0, 0, 0);
  mask.rotation.set(0, 0, 0);
  mask.name = `mask:${src.name}`;
  head.add(mask);
  return mask;
}

/** Emissive multiplier for a rare mask at time t seconds: a slow breathing glow. */
export function glowPulse(t: number): number {
  return 0.75 + 0.5 * (0.5 + 0.5 * Math.sin(t * Math.PI * 1.2));
}

/** Animate a rare mask's emissive materials. Does nothing for ordinary masks. */
export function pulseMask(mask: THREE.Object3D, t: number): void {
  if (mask.userData.rare !== true) return;
  const k = glowPulse(t);
  mask.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshLambertMaterial;
    if (m.emissive !== undefined && m.emissive.getHex() !== 0) m.emissiveIntensity = k;
  });
}
