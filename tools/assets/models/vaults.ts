// One vault set piece per building (vault-001 … vault-004.glb). Each is a frame that sits on the
// vault door tile in the vault wall line, plus a `door` node the client opens when the sim says the
// vault is open (extras.open: 'swing' about the hinge at −x, or 'slide' along +x). The outside of
// the vault is +z; the frame spans three tiles along x (the door tile and one each side).
import { GltfDoc } from '../lib/glb';
import { rotX, rotY, rotZ, translate } from '../lib/mat';
import { hex, shade, type Rgb } from '../lib/mesh';
import { Piece, WALL_H, addPieceMesh, addSharedMaterials } from './kit-common';

type VaultDef = {
  id: string;
  name: string;
  open: 'swing' | 'slide';
  frame: (p: Piece) => void;
  door: (p: Piece) => void; // built relative to the hinge (swing) or the closed position (slide)
  hinge: [number, number, number];
};

const STEEL = hex(0xa8aeb6);
const DARK = hex(0x22252a);

/** Spoked handwheel on the door face (the door plane is x–y, facing +z). */
function wheel(p: Piece, r: number, spokes: number, color: Rgb, z: number): void {
  p.with(translate(0, 0.62, z), () =>
    p.with(rotX(90), () => {
      p.m('metal').loft(
        [
          { y: 0, rx: r },
          { y: 0.03, rx: r },
        ],
        12,
        color,
      );
      p.m('metal').cylinder(r * 0.25, 0.03, 0.07, 8, shade(color, 1.1));
      for (let i = 0; i < spokes; i++) {
        p.with(rotY((i * 360) / spokes), () =>
          p.m('metal').box([-0.012, 0.03, 0], [0.012, 0.05, r * 1.35], color),
        );
      }
    }),
  );
}

/** Thick wall-filling frame with a doorway at the centre tile. */
function frameBlock(p: Piece, color: Rgb, trim: Rgb): void {
  p.m('metal').box([-1.5, 0, -0.5], [-0.5, WALL_H, 0.5], color);
  p.m('metal').box([0.5, 0, -0.5], [1.5, WALL_H, 0.5], color);
  p.m('metal').box([-0.5, 1.15, -0.5], [0.5, WALL_H, 0.5], color);
  p.m('paint').box([-0.56, 0, 0.5], [-0.5, 1.2, 0.56], trim);
  p.m('paint').box([0.5, 0, 0.5], [0.56, 1.2, 0.56], trim);
  p.m('paint').box([-0.56, 1.14, 0.5], [0.56, 1.2, 0.56], trim);
}

export const VAULTS: readonly VaultDef[] = [
  {
    id: 'vault-001',
    name: 'Copperline round door',
    open: 'swing',
    hinge: [-0.5, 0, 0.5],
    frame: (p) => {
      frameBlock(p, hex(0x8a8f98), hex(0xb87333));
      p.m('paint').box([-0.5, 0, -0.5], [0.5, 0.02, 0.5], DARK);
    },
    door: (p) => {
      // Round door hung from the hinge: centre 0.5 to the right of the hinge.
      p.with(translate(0.5, 0, 0), () => {
        p.with(translate(0, 0.6, 0), () =>
          p.with(rotX(90), () =>
            p.m('metal').loft(
              [
                { y: -0.2, rx: 0.5 },
                { y: -0.05, rx: 0.56 },
                { y: 0.0, rx: 0.52 },
              ],
              16,
              (r) => (r === 1 ? hex(0xb87333) : STEEL),
            ),
          ),
        );
        wheel(p, 0.16, 6, hex(0xc8ccd2), 0.02);
        for (const y of [0.25, 0.95])
          p.m('metal').box([-0.62, y, -0.12], [-0.5, y + 0.1, 0.0], hex(0x6a6f78));
      });
    },
  },
  {
    id: 'vault-002',
    name: 'Deco sunburst door',
    open: 'swing',
    hinge: [-0.5, 0, 0.5],
    frame: (p) => {
      frameBlock(p, hex(0x3a3530), hex(0xd8a84a));
      for (let i = 0; i < 5; i++)
        p.m('paint').box(
          [-1.45 + i * 0.05, 0.1, 0.5],
          [-1.43 + i * 0.05, 1.2, 0.52],
          hex(0xd8a84a),
        );
      for (let i = 0; i < 5; i++)
        p.m('paint').box([1.23 + i * 0.05, 0.1, 0.5], [1.25 + i * 0.05, 1.2, 0.52], hex(0xd8a84a));
    },
    door: (p) => {
      p.m('metal').box([0, 0, -0.18], [1, 1.14, 0], hex(0x2f2a26));
      for (let i = 0; i < 9; i++) {
        p.with(translate(0.5, 0.15, 0.002), () =>
          p.with(rotZ(-64 + i * 16), () =>
            p
              .m('paint')
              .box([-0.012, 0, 0], [0.012, i === 0 || i === 8 ? 0.4 : 0.62, 0.01], hex(0xe0b050)),
          ),
        );
      }
      p.m('paint').box([0.3, 0.12, 0], [0.7, 0.2, 0.015], hex(0xe0b050));
      wheel(p, 0.1, 4, hex(0xe0b050), 0.02);
    },
  },
  {
    id: 'vault-003',
    name: 'Tech sliding door',
    open: 'slide',
    hinge: [-0.5, 0, 0.5],
    frame: (p) => {
      frameBlock(p, hex(0x2a2f38), hex(0x3fe0e8));
      p.m('light').box([-1.45, 1.18, 0.5], [1.45, 1.21, 0.52], hex(0x3fe0e8));
      p.m('paint').box([0.62, 0.5, 0.5], [0.8, 0.75, 0.53], DARK);
      p.m('light').box([0.65, 0.6, 0.53], [0.77, 0.7, 0.535], hex(0x5fff8a));
    },
    door: (p) => {
      for (let i = 0; i < 4; i++)
        p.m('metal').box(
          [i * 0.25 + 0.005, 0.01, -0.12],
          [i * 0.25 + 0.245, 1.14, 0],
          hex(0x5a6270),
        );
      p.m('light').box([0.1, 0.55, 0], [0.9, 0.58, 0.01], hex(0x3fe0e8));
    },
  },
  {
    id: 'vault-004',
    name: 'Old green safe door',
    open: 'swing',
    hinge: [-0.5, 0, 0.5],
    frame: (p) => {
      frameBlock(p, hex(0x3f4a3a), hex(0xc8a050));
      p.m('paint').box([-0.5, 0, -0.5], [0.5, 0.02, 0.5], hex(0x5a4030));
    },
    door: (p) => {
      p.m('metal').box([0, 0, -0.22], [1, 1.14, 0], hex(0x2f5a3a));
      p.m('paint').box([0.06, 0.06, 0], [0.94, 1.08, 0.01], hex(0x3a6a46));
      for (const y of [0.1, 1.02])
        p.m('paint').box([0.06, y, 0.01], [0.94, y + 0.02, 0.015], hex(0xd8b050));
      // Big dial and two handles.
      p.with(translate(0.5, 0.72, 0.01), () =>
        p.with(rotX(90), () =>
          p.m('metal').loft(
            [
              { y: 0, rx: 0.12 },
              { y: 0.05, rx: 0.11 },
            ],
            14,
            (_r, s) => (s % 2 === 0 ? hex(0xd8d0b0) : hex(0xb8b090)),
          ),
        ),
      );
      for (const x of [0.32, 0.68])
        p.m('metal').box([x - 0.015, 0.35, 0.01], [x + 0.015, 0.5, 0.07], hex(0xd8b050));
    },
  },
];

export function vaultGlb(def: VaultDef): { glb: Uint8Array; triangles: number } {
  const doc = new GltfDoc();
  const mats = addSharedMaterials(doc);
  const frame = new Piece();
  def.frame(frame);
  const door = new Piece();
  def.door(door);
  const doorNode = doc.addNode({
    name: 'door',
    mesh: addPieceMesh(doc, mats, `${def.id}-door`, door),
    translation: def.hinge,
    extras: { open: def.open },
  });
  const frameNode = doc.addNode({
    name: 'frame',
    mesh: addPieceMesh(doc, mats, `${def.id}-frame`, frame),
  });
  const root = doc.addNode({
    name: def.id,
    children: [frameNode, doorNode],
    extras: { name: def.name, open: def.open },
  });
  doc.addToScene(root);
  return { glb: doc.toGlb(), triangles: frame.triangles + door.triangles };
}
