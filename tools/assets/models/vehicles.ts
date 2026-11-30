// Getaway vehicles in one vehicles.glb: van, heli (with spinning `rotor` and `tailRotor` child
// nodes) and boat. Each faces +z, sits on y = 0 and is centred on the origin. Unbranded.
import { GltfDoc } from '../lib/glb';
import { rotX, rotZ, translate } from '../lib/mat';
import { hex } from '../lib/mesh';
import { Piece, WHITE, addPieceMesh, addSharedMaterials } from './kit-common';

const TYRE = hex(0x1a1b1e);
const GLASS_TINT = hex(0x9fc8d8);

function wheels(
  p: Piece,
  xs: readonly number[],
  zs: readonly number[],
  r: number,
  w: number,
): void {
  for (const x of xs)
    for (const z of zs) {
      p.with(translate(x, r, z), () =>
        p.with(rotZ(90), () => {
          p.m('paint').loft(
            [
              { y: -w / 2, rx: r * 0.8 },
              { y: -w / 2 + 0.01, rx: r },
              { y: w / 2 - 0.01, rx: r },
              { y: w / 2, rx: r * 0.8 },
            ],
            10,
            TYRE,
          );
          p.m('metal').cylinder(r * 0.45, -w / 2 - 0.004, w / 2 + 0.004, 6, hex(0xb8bcc2));
        }),
      );
    }
}

export function van(p: Piece): void {
  const body = hex(0xe9e7e0);
  const stripe = hex(0xe8742c);
  p.m('paint').box([-0.42, 0.14, -0.9], [0.42, 0.95, 0.55], body); // cargo box
  // Cab: a lower box and a sloped wedge with the windscreen on its front face.
  p.m('paint').box([-0.42, 0.14, 0.55], [0.42, 0.5, 0.95], body);
  const W = 0.42;
  const A: [number, number] = [0.5, 0.55]; // (y, z)
  const B: [number, number] = [0.5, 0.95];
  const C: [number, number] = [0.92, 0.78];
  const D: [number, number] = [0.95, 0.55];
  const v = (x: number, q: [number, number]): [number, number, number] => [x, q[0], q[1]];
  const m = p.m('paint');
  m.quad(v(-W, B), v(W, B), v(W, C), v(-W, C), body);
  m.quad(v(-W, C), v(W, C), v(W, D), v(-W, D), body);
  m.tri(v(W, A), v(W, C), v(W, B), body);
  m.tri(v(W, A), v(W, D), v(W, C), body);
  m.tri(v(-W, A), v(-W, B), v(-W, C), body);
  m.tri(v(-W, A), v(-W, C), v(-W, D), body);
  const along = (t: number, x: number): [number, number, number] => [
    x,
    B[0] + (C[0] - B[0]) * t + 0.005,
    B[1] + (C[1] - B[1]) * t + 0.002,
  ];
  p.m('glass').quad(
    along(0.15, -0.38),
    along(0.15, 0.38),
    along(0.9, 0.38),
    along(0.9, -0.38),
    GLASS_TINT,
  );
  for (const s of [1, -1]) {
    p.m('glass').box([s * 0.425 - 0.004, 0.56, 0.58], [s * 0.425 + 0.004, 0.84, 0.76], GLASS_TINT);
    p.m('paint').box([s * 0.425 - 0.005, 0.4, -0.9], [s * 0.425 + 0.005, 0.46, 0.55], stripe);
    p.m('paint').box([s * 0.44, 0.62, 0.55], [s * 0.48, 0.68, 0.6], hex(0x2a2a2a)); // mirrors
  }
  p.m('paint').box([-0.43, 0.1, 0.9], [0.43, 0.22, 0.95], hex(0x3a3d42)); // bumper
  p.m('light').box([-0.38, 0.3, 0.94], [-0.26, 0.38, 0.955], hex(0xfff2c0));
  p.m('light').box([0.26, 0.3, 0.94], [0.38, 0.38, 0.955], hex(0xfff2c0));
  p.m('light').box([-0.4, 0.3, -0.905], [-0.32, 0.45, -0.9], hex(0xff3020));
  p.m('light').box([0.32, 0.3, -0.905], [0.4, 0.45, -0.9], hex(0xff3020));
  p.m('paint').box([-0.01, 0.2, -0.905], [0.01, 0.9, -0.9], hex(0x9a9a9a)); // rear door split
  wheels(p, [-0.38, 0.38], [-0.55, 0.6], 0.15, 0.1);
}

export function heliBody(p: Piece): void {
  const paint = hex(0x2a3a4e);
  const belly = hex(0x1c2634);
  p.m('paint').loft(
    [
      { y: 0.22, rx: 0.16, rz: 0.5, cz: 0.05 },
      { y: 0.3, rx: 0.32, rz: 0.75, cz: 0.08 },
      { y: 0.6, rx: 0.36, rz: 0.82, cz: 0.05 },
      { y: 0.85, rx: 0.3, rz: 0.6, cz: -0.05 },
      { y: 0.95, rx: 0.16, rz: 0.35, cz: -0.1 },
    ],
    12,
    (ring, side) =>
      ring === 0 ? belly : side >= 4 && side <= 7 && ring >= 1 && ring <= 2 ? GLASS_TINT : paint,
  );
  p.with(translate(0, 0.62, -0.7), () =>
    p.with(rotX(-90), () =>
      p.m('paint').loft(
        [
          { y: 0, rx: 0.12, rz: 0.1 },
          { y: 1.2, rx: 0.05, rz: 0.06 },
        ],
        8,
        paint,
      ),
    ),
  ); // tail boom towards −z
  p.m('paint').box([-0.02, 0.6, -1.95], [0.02, 0.95, -1.75], paint); // fin
  p.m('paint').box([-0.25, 0.64, -1.85], [0.25, 0.67, -1.75], paint); // stabiliser
  p.m('light').box([-0.03, 0.2, 0.7], [0.03, 0.24, 0.76], hex(0xfff2c0));
  p.m('paint').box([-0.06, 0.95, -0.06], [0.06, 1.05, 0.06], hex(0x3a3d42)); // mast
  for (const s of [1, -1]) {
    p.m('metal').box([s * 0.32 - 0.02, 0, -0.55], [s * 0.32 + 0.02, 0.03, 0.6], hex(0x9aa0a8)); // skids
    for (const z of [-0.35, 0.35])
      p.m('metal').box(
        [s * 0.3 - 0.015, 0.03, z - 0.015],
        [s * 0.3 + 0.015, 0.26, z + 0.015],
        hex(0x9aa0a8),
      );
  }
}

export function rotor(p: Piece): void {
  p.m('metal').cylinder(0.06, -0.02, 0.03, 8, hex(0x5a5f66));
  for (const a of [0, 90]) {
    const turn = a === 0 ? [1.3, 0.05] : [0.05, 1.3];
    p.m('paint').box(
      [-(turn[0] ?? 0), 0, -(turn[1] ?? 0)],
      [turn[0] ?? 0, 0.015, turn[1] ?? 0],
      hex(0x1f2328),
    );
  }
}

export function tailRotor(p: Piece): void {
  p.m('paint').box([0, -0.18, -0.02], [0.012, 0.18, 0.02], hex(0x1f2328));
  p.m('paint').box([0, -0.02, -0.18], [0.012, 0.02, 0.18], hex(0x1f2328));
}

export function boat(p: Piece): void {
  const hull = hex(0xeef0f2);
  const trim = hex(0x1b9b8f);
  p.m('paint').loft(
    [
      { y: 0.0, rx: 0.18, rz: 0.75, cz: -0.1 },
      { y: 0.12, rx: 0.36, rz: 0.95, cz: -0.02 },
      { y: 0.3, rx: 0.42, rz: 1.05, cz: 0.0 },
      { y: 0.34, rx: 0.42, rz: 1.05, cz: 0.0 },
    ],
    12,
    (ring) => (ring === 0 ? hex(0x2a2e34) : ring === 2 ? trim : hull),
    { caps: true },
  );
  p.m('paint').box([-0.36, 0.34, -0.85], [0.36, 0.36, 0.6], hex(0xb8a080)); // deck
  p.m('glass').box([-0.3, 0.36, 0.2], [0.3, 0.6, 0.26], GLASS_TINT);
  p.m('paint').box([-0.25, 0.36, -0.2], [0.25, 0.5, 0.15], hex(0x2a2e34)); // seats
  p.m('paint').box([-0.12, 0.2, -1.2], [0.12, 0.55, -0.98], hex(0x23262a)); // outboard
  p.m('metal').box([-0.03, -0.1, -1.15], [0.03, 0.2, -1.05], hex(0x8a9098));
  p.m('light').box([-0.03, 0.36, 0.95], [0.03, 0.42, 1.0], hex(0x5fff8a));
  p.m('paint').box([-0.43, 0.3, 0.95], [0.43, 0.32, 1.0], WHITE);
}

export const VEHICLES = ['van', 'heli', 'boat'] as const;

export function vehiclesGlb(): { glb: Uint8Array; triangles: Record<string, number> } {
  const doc = new GltfDoc();
  const mats = addSharedMaterials(doc);
  const triangles: Record<string, number> = {};
  const add = (
    name: string,
    build: (p: Piece) => void,
    at: [number, number, number],
    children: number[] = [],
  ): number => {
    const p = new Piece();
    build(p);
    triangles[name] = p.triangles;
    return doc.addNode({ name, mesh: addPieceMesh(doc, mats, name, p), translation: at, children });
  };
  const vanNode = add('van', van, [0, 0, 0]);
  const rotorNode = add('rotor', rotor, [0, 1.05, 0]);
  const tailNode = add('tailRotor', tailRotor, [0.03, 0.78, -1.82]);
  const heliNode = add('heli', heliBody, [3, 0, 0], [rotorNode, tailNode]);
  const boatNode = add('boat', boat, [6, 0, 0]);
  doc.addToScene(vanNode, heliNode, boatNode);
  return { glb: doc.toGlb(), triangles };
}
