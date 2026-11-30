// The three rigged characters: crew member (the player), security guard and police officer.
// One shared body plan in low-poly lofts, rigidly skinned to the rig, with per-character outfits
// and accessories. Each .glb holds the skinned body, the skeleton and the six clips.
import { GltfDoc } from '../lib/glb';
import { hex, shade, type MeshBuilder } from '../lib/mesh';
import { CLIPS, clipChannels } from './anims';
import { belt, buildBody, cap, type Outfit } from './body';
import { addSkeleton, boneIndex } from './rig';

export type { Outfit };

export const CREW: Outfit = {
  skin: hex(0xc99a74),
  top: hex(0x26282e),
  topTrim: hex(0xe8742c), // sodium-orange stripe
  legs: hex(0x2b3446),
  shoes: hex(0x9aa0a8),
  hands: hex(0x17181b),
  hair: hex(0x2a1d14),
};

export const GUARD: Outfit = {
  skin: hex(0xb07a55),
  top: hex(0x8fa3b8),
  topTrim: hex(0x5d6f82),
  legs: hex(0x232b3a),
  shoes: hex(0x15161a),
  hands: hex(0xb07a55),
  hair: hex(0x1c1410),
};

export const POLICE: Outfit = {
  skin: hex(0x8d5b3d),
  top: hex(0x1d2740),
  topTrim: hex(0xd8e04a),
  legs: hex(0x161c2c),
  shoes: hex(0x101114),
  hands: hex(0x101114),
  hair: hex(0x15100c),
};

export const CHARACTER_BODIES: Readonly<Record<'crew' | 'guard' | 'police', () => MeshBuilder>> = {
  crew: () =>
    buildBody(CREW, {
      hair: true,
      extras(mb) {
        // Hood folded at the neck and a slim backpack.
        mb.joint = boneIndex('chest');
        mb.loft(
          [
            { y: 0.78, rx: 0.085, rz: 0.06, cz: -0.012 },
            { y: 0.82, rx: 0.075, rz: 0.06, cz: -0.02 },
          ],
          10,
          shade(CREW.top, 1.2),
          { caps: false },
        );
        mb.box([-0.08, 0.58, -0.115], [0.08, 0.77, -0.06], hex(0x3a3f2e), { pz: null });
        mb.box([-0.07, 0.6, -0.125], [0.07, 0.66, -0.112], hex(0x2f3326));
        for (const s of [1, -1])
          mb.box([s * 0.07 - 0.012, 0.6, -0.068], [s * 0.07 + 0.012, 0.78, 0.07], hex(0x22251c));
        belt(mb, hex(0x15161a), hex(0x7d7f84));
      },
    }),
  guard: () =>
    buildBody(GUARD, {
      hair: true,
      extras(mb) {
        cap(mb, hex(0x1e2533), hex(0x141922), null, false);
        belt(mb, hex(0x141414), hex(0xc8b04a));
        mb.joint = boneIndex('hips');
        mb.box([0.085, 0.45, -0.02], [0.115, 0.51, 0.03], hex(0x1d1d1d)); // radio
        mb.cube([0.1, 0.52, 0.0], [0.006, 0.03, 0.006], hex(0x111111));
        mb.box([-0.115, 0.43, -0.015], [-0.09, 0.515, 0.015], hex(0x2a2a2a)); // torch
        mb.joint = boneIndex('chest');
        mb.cube([0.05, 0.73, 0.07], [0.03, 0.035, 0.006], hex(0xd6b648)); // badge
        mb.cube([-0.05, 0.73, 0.069], [0.04, 0.01, 0.004], shade(GUARD.top, 0.7)); // pocket flap
      },
    }),
  police: () =>
    buildBody(POLICE, {
      hair: false,
      extras(mb) {
        cap(mb, hex(0x141a2a), hex(0x0c0f17), hex(0xe9ecef), true);
        belt(mb, hex(0x0d0d0f), hex(0x9aa0a8));
        // Hi-vis vest over the chest with reflective bands.
        mb.joint = boneIndex('chest');
        const vest = hex(0xc9d63c);
        const band = hex(0xdfe6ea);
        mb.loft(
          [
            { y: 0.64, rx: 0.108, rz: 0.071 },
            { y: 0.68, rx: 0.116, rz: 0.075, cz: 0.004 },
            { y: 0.705, rx: 0.119, rz: 0.075, cz: 0.004 },
            { y: 0.765, rx: 0.126, rz: 0.071 },
          ],
          10,
          (ring) => (ring === 1 ? band : vest),
          { caps: false },
        );
        mb.joint = boneIndex('spine');
        mb.loft(
          [
            { y: 0.56, rx: 0.1, rz: 0.066 },
            { y: 0.64, rx: 0.106, rz: 0.07 },
          ],
          10,
          vest,
          { caps: false },
        );
        mb.joint = boneIndex('upperArm_L');
        mb.box([0.155, 0.71, -0.02], [0.17, 0.76, 0.02], hex(0x111111)); // shoulder radio
        mb.joint = boneIndex('hips');
        mb.box([-0.12, 0.44, -0.02], [-0.095, 0.51, 0.03], hex(0x151515)); // baton holder
      },
    }),
};

/** A complete character .glb: skinned body, skeleton and the six clips. */
export function characterGlb(kind: 'crew' | 'guard' | 'police'): {
  glb: Uint8Array;
  triangles: number;
} {
  const doc = new GltfDoc();
  const material = doc.addMaterial({ name: `${kind}-body` });
  const { joints, inverseBind } = addSkeleton(doc);
  const body = CHARACTER_BODIES[kind]();
  const mesh = doc.addMesh(`${kind}-body`, [{ mb: body, material, skinned: true }]);
  const skin = doc.addSkin(joints, inverseBind, joints[0] ?? 0);
  const bodyNode = doc.addNode({ name: `${kind}-body`, mesh, skin });
  const top = doc.addNode({ name: kind, children: [joints[0] ?? 0, bodyNode] });
  doc.addToScene(top);
  for (const clip of CLIPS) {
    doc.addAnimation(clip.name, clipChannels(clip, joints), {
      loop: clip.loop,
      tilesPerSecond: clip.tilesPerSecond,
    });
  }
  return { glb: doc.toGlb(), triangles: body.triangles };
}
