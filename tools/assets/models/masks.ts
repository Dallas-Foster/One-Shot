// The 16 masks (default + 12 shop, docs/build-plan.md section 14, + the 3 Founder Pack masks)
// in one masks.glb: one root node
// per mask, named by its item id, in head-bone space. Rare masks carry extras.rare and use an
// emissive material the client pulses.
import { GltfDoc } from '../lib/glb';
import { MeshBuilder } from '../lib/mesh';
import { balaclava, clown, hockey, paperBag, welder } from './masks-basic';
import { blueprint, safecracker, vaultDial } from './masks-founder';
import {
  astronaut,
  chromeSkull,
  disco,
  ghost,
  goldBar,
  mirror,
  neonOni,
  tiger,
} from './masks-premium';

export type MaskTier = 'default' | 'loot' | 'premium' | 'rare' | 'founder';

export type MaskDef = {
  id: string;
  name: string;
  tier: MaskTier;
  build: (mb: MeshBuilder, glow: MeshBuilder) => void;
  glow?: 'gold' | 'neon' | 'mirror';
};

/** Item ids and order match the shop catalog (packages/shared/src/catalog.ts CATALOG_MASK_IDS). */
export const MASKS: readonly MaskDef[] = [
  { id: 'balaclava', name: 'Plain Balaclava', tier: 'default', build: balaclava },
  { id: 'hockey', name: 'Hockey', tier: 'loot', build: hockey },
  { id: 'paper-bag', name: 'Paper Bag', tier: 'loot', build: paperBag },
  { id: 'clown', name: 'Clown', tier: 'loot', build: clown },
  { id: 'welder', name: 'Welder', tier: 'loot', build: welder },
  { id: 'chrome-skull', name: 'Chrome Skull', tier: 'premium', build: chromeSkull },
  { id: 'tiger', name: 'Tiger', tier: 'premium', build: tiger },
  { id: 'astronaut', name: 'Astronaut', tier: 'premium', build: astronaut },
  { id: 'disco', name: 'Disco', tier: 'premium', build: disco },
  { id: 'ghost', name: 'Ghost', tier: 'premium', build: ghost },
  { id: 'gold-bar', name: 'Gold Bar', tier: 'rare', build: goldBar, glow: 'gold' },
  { id: 'neon-oni', name: 'Neon Oni', tier: 'rare', build: neonOni, glow: 'neon' },
  { id: 'mirror', name: 'Mirror', tier: 'rare', build: mirror, glow: 'mirror' },
  { id: 'blueprint', name: 'Blueprint', tier: 'founder', build: blueprint },
  { id: 'safecracker', name: 'Safecracker', tier: 'founder', build: safecracker },
  { id: 'vault-dial', name: 'Vault Dial', tier: 'founder', build: vaultDial, glow: 'gold' },
];

export function buildMask(def: MaskDef): { mb: MeshBuilder; glow: MeshBuilder; triangles: number } {
  const mb = new MeshBuilder();
  const glow = new MeshBuilder();
  def.build(mb, glow);
  return { mb, glow, triangles: mb.triangles + glow.triangles };
}

export function masksGlb(): { glb: Uint8Array; triangles: Record<string, number> } {
  const doc = new GltfDoc();
  const plain = doc.addMaterial({ name: 'mask' });
  const glowMat = {
    gold: doc.addMaterial({
      name: 'mask-glow-gold',
      emissive: [0.35, 0.22, 0.02],
      metallic: 0.6,
      roughness: 0.4,
    }),
    neon: doc.addMaterial({ name: 'mask-glow-neon', emissive: [0.1, 0.8, 0.9] }),
    mirror: doc.addMaterial({
      name: 'mask-mirror',
      emissive: [0.12, 0.14, 0.18],
      metallic: 1,
      roughness: 0.15,
    }),
  };
  const triangles: Record<string, number> = {};
  MASKS.forEach((def, i) => {
    const m = buildMask(def);
    triangles[def.id] = m.triangles;
    const parts = [{ mb: m.mb, material: plain }];
    if (def.glow !== undefined) parts.push({ mb: m.glow, material: glowMat[def.glow] });
    const mesh = doc.addMesh(def.id, parts);
    // Spread out along x so the file previews nicely; the client resets the position.
    const node = doc.addNode({
      name: def.id,
      mesh,
      translation: [i * 0.3, 0, 0],
      extras: { name: def.name, tier: def.tier, rare: def.tier === 'rare' },
    });
    doc.addToScene(node);
  });
  return { glb: doc.toGlb(), triangles };
}
