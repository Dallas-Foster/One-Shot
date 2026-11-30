// Kit pieces, part 2: office and bank furniture. All unbranded.
import { rotX, rotY } from '../lib/mat';
import { hex, shade } from '../lib/mesh';
import { WHITE, type Piece, type PieceDef } from './kit-common';

const DARK = hex(0x24272c);
const STEEL = hex(0x9aa0a8);

function desk(p: Piece): void {
  p.m('wood').box([-0.45, 0.42, -0.25], [0.45, 0.46, 0.25], WHITE);
  for (const x of [-0.42, 0.38]) p.m('paint').box([x, 0, -0.22], [x + 0.04, 0.42, 0.22], DARK);
  p.m('wood').box([0.12, 0.08, -0.22], [0.38, 0.42, 0.2], shade(WHITE, 0.85));
  for (const y of [0.18, 0.3]) p.m('metal').box([0.2, y, 0.2], [0.3, y + 0.02, 0.22], STEEL);
}

function chair(p: Piece, office: boolean): void {
  if (office) {
    p.m('metal').cylinder(0.025, 0.05, 0.26, 6, STEEL);
    for (let i = 0; i < 5; i++)
      p.with(rotY(i * 72), () => p.m('paint').box([-0.02, 0.02, 0], [0.02, 0.05, 0.2], DARK));
    p.m('paint').box([-0.18, 0.26, -0.18], [0.18, 0.32, 0.18], hex(0x2f3a4a));
    p.m('paint').box([-0.17, 0.32, -0.2], [0.17, 0.7, -0.15], hex(0x2f3a4a));
    return;
  }
  p.m('wood').box([-0.17, 0.25, -0.17], [0.17, 0.29, 0.17], WHITE);
  for (const [x, z] of [
    [-0.15, -0.15],
    [0.12, -0.15],
    [-0.15, 0.12],
    [0.12, 0.12],
  ] as const)
    p.m('wood').box([x, 0, z], [x + 0.03, 0.25, z + 0.03], WHITE);
  p.m('wood').box([-0.17, 0.29, -0.17], [0.17, 0.62, -0.14], WHITE);
}

export const FURNITURE_PIECES: readonly PieceDef[] = [
  { name: 'desk', build: desk },
  {
    name: 'desk_computer',
    build: (p) => {
      desk(p);
      p.m('paint').box([-0.2, 0.46, -0.12], [0.08, 0.66, -0.08], hex(0x1c1e22));
      p.m('light').box([-0.18, 0.48, -0.08], [0.06, 0.64, -0.075], hex(0x4fd6c4), { nz: null });
      p.m('paint').box([-0.08, 0.46, -0.08], [-0.04, 0.5, -0.05], DARK);
      p.m('paint').box([-0.22, 0.46, 0.0], [0.06, 0.47, 0.1], hex(0x3a3d42));
    },
  },
  { name: 'office_chair', build: (p) => chair(p, true) },
  { name: 'chair', build: (p) => chair(p, false) },
  {
    name: 'filing_cabinet',
    build: (p) => {
      p.m('metal').box([-0.2, 0, -0.25], [0.2, 0.75, 0.25], hex(0x8c96a0));
      for (let i = 0; i < 3; i++) {
        p.m('paint').box(
          [-0.18, 0.04 + i * 0.24, 0.25],
          [0.18, 0.24 + i * 0.24, 0.26],
          hex(0x7a848e),
        );
        p.m('metal').box([-0.06, 0.16 + i * 0.24, 0.26], [0.06, 0.18 + i * 0.24, 0.28], STEEL);
      }
    },
  },
  {
    name: 'bookshelf',
    build: (p) => {
      p.m('wood').box([-0.45, 0, -0.15], [0.45, 1.1, -0.12], WHITE);
      for (const x of [-0.45, 0.42]) p.m('wood').box([x, 0, -0.15], [x + 0.03, 1.1, 0.15], WHITE);
      for (let i = 0; i < 4; i++) {
        const y = 0.02 + i * 0.27;
        p.m('wood').box([-0.42, y, -0.12], [0.42, y + 0.03, 0.15], WHITE);
        for (let k = 0; k < 7; k++)
          p.m('paint').box(
            [-0.4 + k * 0.11, y + 0.03, -0.1],
            [-0.33 + k * 0.11, y + 0.2 - (k % 3) * 0.02, 0.1],
            [hex(0x8a2b2b), hex(0x2b4a6a), hex(0x3a5a3a), hex(0x7a6a3a)][k % 4] ?? DARK,
          );
      }
    },
  },
  {
    name: 'sofa',
    build: (p) => {
      const c = hex(0x6a3a32);
      p.m('paint').box([-0.6, 0.08, -0.25], [0.6, 0.3, 0.25], c);
      p.m('paint').box([-0.6, 0.3, -0.25], [0.6, 0.62, -0.12], shade(c, 0.9));
      for (const x of [-0.6, 0.48])
        p.m('paint').box([x, 0.08, -0.25], [x + 0.12, 0.45, 0.25], shade(c, 0.85));
      p.m('paint').box([-0.58, 0, -0.23], [0.58, 0.08, 0.23], DARK);
    },
  },
  {
    name: 'coffee_table',
    build: (p) => {
      p.m('glass').box([-0.35, 0.28, -0.2], [0.35, 0.3, 0.2], WHITE);
      for (const x of [-0.32, 0.29]) p.m('metal').box([x, 0, -0.18], [x + 0.03, 0.28, 0.18], STEEL);
    },
  },
  {
    name: 'counter',
    build: (p) => {
      p.m('marble').box([-0.5, 0, -0.25], [0.5, 0.62, 0.25], WHITE);
      p.m('wood').box([-0.52, 0.62, -0.28], [0.52, 0.66, 0.28], WHITE);
      p.m('paint').box([-0.5, 0, 0.25], [0.5, 0.06, 0.26], DARK);
    },
  },
  {
    name: 'teller_window',
    build: (p) => {
      p.m('marble').box([-0.5, 0, -0.25], [0.5, 0.62, 0.25], WHITE);
      p.m('wood').box([-0.52, 0.62, -0.28], [0.52, 0.66, 0.28], WHITE);
      p.m('glass').box([-0.5, 0.66, -0.02], [0.5, 1.25, 0.02], WHITE);
      p.m('metal').box([-0.15, 0.66, -0.04], [0.15, 0.7, 0.04], STEEL);
      for (const x of [-0.52, 0.48])
        p.m('metal').box([x, 0.66, -0.04], [x + 0.04, 1.25, 0.04], hex(0xb88a4a));
    },
  },
  {
    name: 'water_cooler',
    build: (p) => {
      p.m('paint').box([-0.13, 0, -0.13], [0.13, 0.55, 0.13], hex(0xe8e8e4));
      p.m('glass').loft(
        [
          { y: 0.55, rx: 0.1 },
          { y: 0.8, rx: 0.11 },
          { y: 0.85, rx: 0.05 },
        ],
        8,
        hex(0x9fd8f0),
      );
      p.m('paint').box([-0.04, 0.35, 0.13], [0.04, 0.4, 0.15], hex(0x2f6fd0));
    },
  },
  {
    name: 'plant_pot',
    build: (p) => {
      p.m('paint').loft(
        [
          { y: 0, rx: 0.1 },
          { y: 0.25, rx: 0.14 },
        ],
        8,
        hex(0xb5643a),
      );
      for (let i = 0; i < 6; i++) {
        p.with(rotY(i * 60), () =>
          p.with(rotX(-25 - (i % 2) * 15), () =>
            p.m('paint').loft(
              [
                { y: 0.2, rx: 0.02 },
                { y: 0.45, rx: 0.06, rz: 0.015 },
                { y: 0.62, rx: 0 },
              ],
              4,
              hex(0x3f8a4a),
            ),
          ),
        );
      }
    },
  },
  {
    name: 'bin',
    build: (p) =>
      p.m('metal').loft(
        [
          { y: 0, rx: 0.1 },
          { y: 0.3, rx: 0.12 },
        ],
        8,
        hex(0x6a7078),
        { caps: false },
      ),
  },
  {
    name: 'lamp_floor',
    build: (p) => {
      p.m('metal').cylinder(0.1, 0, 0.02, 8, DARK);
      p.m('metal').cylinder(0.012, 0.02, 1.0, 6, STEEL);
      p.m('light').loft(
        [
          { y: 0.95, rx: 0.16 },
          { y: 1.12, rx: 0.08 },
        ],
        8,
        hex(0xffe0a0),
        { caps: false },
      );
    },
  },
  {
    name: 'locker',
    build: (p) => {
      for (let i = 0; i < 2; i++) {
        p.m('metal').box([-0.4 + i * 0.4, 0, -0.2], [-0.01 + i * 0.4, 1.15, 0.2], hex(0x5a7a8a));
        for (let k = 0; k < 4; k++)
          p.m('paint').box(
            [-0.35 + i * 0.4, 0.9 + k * 0.04, 0.2],
            [-0.06 + i * 0.4, 0.92 + k * 0.04, 0.21],
            DARK,
          );
      }
    },
  },
  {
    name: 'server_rack',
    build: (p) => {
      p.m('paint').box([-0.25, 0, -0.3], [0.25, 1.2, 0.3], hex(0x16181c));
      for (let i = 0; i < 8; i++) {
        p.m('metal').box(
          [-0.22, 0.08 + i * 0.13, 0.3],
          [0.22, 0.18 + i * 0.13, 0.31],
          hex(0x30343a),
        );
        p.m('light').box(
          [0.14, 0.12 + i * 0.13, 0.31],
          [0.18, 0.14 + i * 0.13, 0.315],
          i % 3 === 0 ? hex(0xff6a3a) : hex(0x4fe36a),
        );
      }
    },
  },
  {
    name: 'vending_machine',
    build: (p) => {
      p.m('paint').box([-0.3, 0, -0.3], [0.3, 1.25, 0.3], hex(0x2a6f8a));
      p.m('glass').box([-0.24, 0.4, 0.3], [0.08, 1.15, 0.32], WHITE);
      p.m('light').box([0.12, 0.7, 0.3], [0.26, 1.15, 0.31], hex(0xe8f4ff));
      p.m('paint').box([-0.24, 0.1, 0.3], [0.08, 0.3, 0.33], DARK);
    },
  },
  {
    name: 'deposit_boxes',
    build: (p) => {
      p.m('metal').box([-0.5, 0, -0.2], [0.5, 1.25, 0.15], hex(0x8a8f96));
      for (let r = 0; r < 6; r++)
        for (let c = 0; c < 5; c++) {
          const x = -0.47 + c * 0.19;
          const y = 0.04 + r * 0.2;
          p.m('metal').box([x, y, 0.15], [x + 0.17, y + 0.18, 0.17], hex(0xb8a070));
          p.m('paint').box([x + 0.07, y + 0.07, 0.17], [x + 0.1, y + 0.1, 0.18], DARK);
        }
    },
  },
];
