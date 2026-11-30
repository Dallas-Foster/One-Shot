// Kit pieces, part 3: crates, loot, keycards and the security camera. All unbranded.
import { rotX, rotY, rotZ, translate } from '../lib/mat';
import { hex, shade } from '../lib/mesh';
import { WHITE, type Piece, type PieceDef } from './kit-common';

const DARK = hex(0x24272c);
const STEEL = hex(0x9aa0a8);
const CASH = hex(0x7fbf6a);
const PAPER = hex(0xefe6c8);
const GOLD = hex(0xf0bb3a);

function crate(p: Piece, s: number, y = 0): void {
  p.m('wood').box([-s, y, -s], [s, y + 2 * s, s], WHITE);
  const e = 0.012;
  for (const [a, b] of [
    [-s, -s],
    [s - 0.05, -s],
    [-s, s - 0.05],
    [s - 0.05, s - 0.05],
  ] as const) {
    p.m('wood').box([a - e, y, b - e], [a + 0.05 + e, y + 2 * s, b + 0.05 + e], shade(WHITE, 0.7));
  }
  p.m('paint').box([-s - e, y + s - 0.02, -s - e], [s + e, y + s + 0.02, s + e], hex(0x5a4a38), {
    ny: null,
    py: null,
  });
}

/** Banded bundle of notes or papers. */
function bundle(
  p: Piece,
  x: number,
  y: number,
  z: number,
  color: readonly [number, number, number],
  band: number,
): void {
  p.m('paint').box([x - 0.07, y, z - 0.035], [x + 0.07, y + 0.035, z + 0.035], color);
  p.m('paint').box([x - 0.015, y - 0.002, z - 0.037], [x + 0.015, y + 0.037, z + 0.037], hex(band));
}

function goldBar(p: Piece, x: number, y: number, z: number, turn: number): void {
  p.with(translate(x, y, z), () =>
    p.with(rotY(turn), () =>
      p.m('metal').loft(
        [
          { y: 0, rx: 0.08, rz: 0.04 },
          { y: 0.045, rx: 0.06, rz: 0.028 },
        ],
        4,
        GOLD,
        { startDeg: 45 },
      ),
    ),
  );
}

function keycard(p: Piece, color: number): void {
  p.m('paint').box([-0.07, 0.01, -0.045], [0.07, 0.022, 0.045], hex(color));
  p.m('paint').box([-0.055, 0.022, -0.03], [-0.01, 0.024, 0.01], hex(0xe8e0b0));
  p.m('paint').box([0.0, 0.022, -0.035], [0.06, 0.024, -0.025], WHITE);
}

export const PROP_PIECES: readonly PieceDef[] = [
  {
    name: 'cash_trolley',
    build: (p) => {
      p.m('metal').box([-0.3, 0.1, -0.2], [0.3, 0.13, 0.2], STEEL);
      p.m('metal').box([-0.3, 0.5, -0.2], [0.3, 0.53, 0.2], STEEL);
      for (const [x, z] of [
        [-0.3, -0.2],
        [0.27, -0.2],
        [-0.3, 0.17],
        [0.27, 0.17],
      ] as const) {
        p.m('metal').box([x, 0.05, z], [x + 0.03, 0.53, z + 0.03], STEEL);
        p.m('paint').with(translate(x + 0.015, 0.04, z + 0.015), () =>
          p.m('paint').cube([0, 0, 0], [0.04, 0.08, 0.02], DARK),
        );
      }
      for (let i = 0; i < 6; i++)
        bundle(p, -0.18 + (i % 3) * 0.16, 0.53 + Math.floor(i / 3) * 0.036, 0, CASH, 0xe8e0b0);
    },
  },
  { name: 'crate_small', build: (p) => crate(p, 0.2) },
  { name: 'crate_large', build: (p) => crate(p, 0.35) },
  {
    name: 'crate_stack',
    build: (p) => {
      crate(p, 0.3);
      p.with(translate(0.05, 0, 0.02), () => p.with(rotY(12), () => crate(p, 0.22, 0.6)));
    },
  },
  {
    name: 'pallet',
    build: (p) => {
      for (const z of [-0.4, -0.05, 0.3])
        p.m('wood').box([-0.45, 0, z], [0.45, 0.08, z + 0.1], shade(WHITE, 0.85));
      for (let i = 0; i < 5; i++)
        p.m('wood').box([-0.45 + i * 0.19, 0.08, -0.45], [-0.32 + i * 0.19, 0.11, 0.45], WHITE);
    },
  },
  {
    name: 'barrel',
    build: (p) => {
      p.m('metal').loft(
        [
          { y: 0, rx: 0.2 },
          { y: 0.3, rx: 0.22 },
          { y: 0.6, rx: 0.2 },
        ],
        10,
        (ring) => (ring === 0 ? hex(0x2f6fd0) : hex(0x2a5fb0)),
      );
      p.m('paint').loft(
        [
          { y: 0.29, rx: 0.223 },
          { y: 0.32, rx: 0.223 },
        ],
        10,
        DARK,
        { caps: false },
      );
    },
  },
  {
    name: 'traffic_cone',
    build: (p) => {
      p.m('paint').box([-0.13, 0, -0.13], [0.13, 0.03, 0.13], hex(0xe8742c));
      p.m('paint').loft(
        [
          { y: 0.03, rx: 0.1 },
          { y: 0.15, rx: 0.075 },
          { y: 0.2, rx: 0.06 },
          { y: 0.4, rx: 0.015 },
        ],
        8,
        (ring) => (ring === 1 ? WHITE : hex(0xe8742c)),
      );
    },
  },
  {
    name: 'loot_cash',
    build: (p) => {
      for (let i = 0; i < 9; i++)
        bundle(
          p,
          -0.08 + (i % 2) * 0.16,
          0.0 + Math.floor(i / 3) * 0.036,
          -0.045 + (i % 3) * 0.045,
          CASH,
          0xe8e0b0,
        );
    },
    extras: { loot: 'cash' },
  },
  {
    name: 'loot_bonds',
    build: (p) => {
      for (let i = 0; i < 6; i++)
        bundle(
          p,
          (i % 2) * 0.03 - 0.015,
          i * 0.036,
          0,
          i % 2 === 0 ? PAPER : shade(PAPER, 0.92),
          0x8a2b2b,
        );
      p.m('paint').box([-0.09, 0, -0.06], [0.09, 0.005, 0.06], hex(0x6a4a2a));
    },
    extras: { loot: 'bonds' },
  },
  {
    name: 'loot_gold',
    build: (p) => {
      for (let i = 0; i < 3; i++) goldBar(p, -0.12 + i * 0.12, 0, 0, 0);
      for (let i = 0; i < 2; i++) goldBar(p, -0.06 + i * 0.12, 0.045, 0, 0);
      goldBar(p, 0, 0.09, 0, 0);
    },
    extras: { loot: 'gold' },
  },
  {
    name: 'duffel_bag',
    build: (p) => {
      p.with(rotZ(90), () =>
        p.m('paint').loft(
          [
            { y: -0.2, rx: 0.08 },
            { y: -0.17, rx: 0.12 },
            { y: 0.17, rx: 0.12 },
            { y: 0.2, rx: 0.08 },
          ],
          8,
          (ring) => (ring === 1 ? hex(0x23262a) : hex(0x2e3238)),
        ),
      );
      p.m('paint').box([-0.12, 0.11, -0.015], [0.12, 0.13, 0.015], hex(0xe8742c));
    },
  },
  { name: 'keycard_red', build: (p) => keycard(p, 0xc8352d), extras: { keycard: 'red' } },
  { name: 'keycard_blue', build: (p) => keycard(p, 0x2e5bd0), extras: { keycard: 'blue' } },
  {
    name: 'keycard_reader',
    build: (p) => {
      p.m('paint').box([-0.05, 0.5, -0.02], [0.05, 0.68, 0.02], DARK);
      p.m('light').box([-0.03, 0.62, 0.02], [0.03, 0.65, 0.025], hex(0xff3a2a));
    },
  },
  {
    name: 'security_camera',
    // Origin at the wall mount; the lens looks along +z (the client turns it to the sweep angle).
    build: (p) => {
      p.m('paint').box([-0.05, -0.05, -0.04], [0.05, 0.05, 0.0], DARK);
      p.m('metal').box([-0.015, -0.015, 0.0], [0.015, 0.015, 0.08], STEEL);
      p.with(translate(0, -0.02, 0.16), () =>
        p.with(rotX(-12), () => {
          p.m('paint').box([-0.055, -0.045, -0.1], [0.055, 0.045, 0.08], hex(0xe4e6e8));
          p.with(rotX(90), () => p.m('paint').cylinder(0.03, 0.08, 0.1, 8, hex(0x15171a)));
          p.m('light').box([0.03, 0.02, 0.08], [0.045, 0.035, 0.085], hex(0xff2a2a));
        }),
      );
    },
  },
];
