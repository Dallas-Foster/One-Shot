// Kit pieces, part 1b: doors, windows, stairs and roof parts.
import { rotY, translate } from '../lib/mat';
import { hex } from '../lib/mesh';
import { DOOR_H, WALL_H, WHITE, type Piece, type PieceDef } from './kit-common';
import { FRAME, H, WALL_PIECES } from './kit-walls';

function doorSlab(p: Piece, tint: number, stripe: number | null): void {
  p.m('paint').box([-H, 0, -0.12], [-0.42, DOOR_H + 0.06, 0.12], FRAME);
  p.m('paint').box([0.42, 0, -0.12], [H, DOOR_H + 0.06, 0.12], FRAME);
  p.m('paint').box([-H, DOOR_H, -0.12], [H, WALL_H, 0.12], FRAME);
  p.m('wood').box([-0.42, 0, -0.05], [0.42, DOOR_H, 0.05], hex(tint));
  if (stripe !== null) {
    for (const z of [0.051, -0.051]) {
      const zz = z > 0 ? [z, z + 0.004] : [z - 0.004, z];
      p.m('paint').box([-0.42, 0.62, zz[0] ?? 0], [0.42, 0.7, zz[1] ?? 0], hex(stripe));
    }
  }
  for (const z of [0.05, -0.07])
    p.m('metal').box([0.28, 0.55, z], [0.36, 0.58, z + 0.02], hex(0xd8d8d0));
}

function glassPane(p: Piece, hole: boolean): void {
  p.m('paint').box([-H, 0, -0.08], [H, 0.1, 0.08], FRAME);
  p.m('paint').box([-H, WALL_H - 0.08, -0.08], [H, WALL_H, 0.08], FRAME);
  p.m('paint').box([-H, 0.1, -0.08], [-0.44, WALL_H - 0.08, 0.08], FRAME);
  p.m('paint').box([0.44, 0.1, -0.08], [H, WALL_H - 0.08, 0.08], FRAME);
  if (!hole) {
    p.m('glass').box([-0.44, 0.1, -0.02], [0.44, WALL_H - 0.08, 0.02], WHITE);
    return;
  }
  // A pane with a round hole: glass between a circle at chest height and the frame's inner edge.
  const g = p.m('glass');
  const cy = 0.65;
  const r = 0.22;
  const hw = 0.44;
  const hh = 0.55;
  const corner = Math.atan2(hh, hw);
  const angles = [
    ...Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2),
    corner,
    Math.PI - corner,
    Math.PI + corner,
    2 * Math.PI - corner,
  ];
  angles.sort((a, b) => a - b);
  const edge = (a: number): [number, number, number] => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const t = Math.min(hw / Math.max(Math.abs(c), 1e-6), hh / Math.max(Math.abs(s), 1e-6));
    return [c * t, cy + s * t, 0];
  };
  const ring = (a: number): [number, number, number] => [Math.cos(a) * r, cy + Math.sin(a) * r, 0];
  angles.forEach((a0, i) => {
    const a1 = angles[(i + 1) % angles.length] ?? 0;
    const b1 = i + 1 === angles.length ? a1 + Math.PI * 2 : a1;
    g.quad(ring(a0), edge(a0), edge(b1), ring(b1), WHITE);
  });
}

const OPENINGS: readonly PieceDef[] = [
  { name: 'door_wood', build: (p) => doorSlab(p, 0xc8a07a, null) },
  {
    name: 'door_red',
    build: (p) => {
      doorSlab(p, 0xd8b8b0, 0xc8352d);
      p.m('paint').box([0.44, 0.55, 0.12], [0.5, 0.7, 0.15], hex(0xc8352d));
    },
  },
  {
    name: 'door_blue',
    build: (p) => {
      doorSlab(p, 0xb8c4dc, 0x2e5bd0);
      p.m('paint').box([0.44, 0.55, 0.12], [0.5, 0.7, 0.15], hex(0x2e5bd0));
    },
  },
  {
    name: 'door_open',
    build: (p) => {
      p.m('paint').box([-H, 0, -0.12], [-0.42, DOOR_H + 0.06, 0.12], FRAME);
      p.m('paint').box([0.42, 0, -0.12], [H, DOOR_H + 0.06, 0.12], FRAME);
      p.m('paint').box([-H, DOOR_H, -0.12], [H, WALL_H, 0.12], FRAME);
      p.with(translate(-0.42, 0, 0.1), () =>
        p.with(rotY(-95), () => p.m('wood').box([0, 0, -0.05], [0.84, DOOR_H, 0.0], hex(0xc8a07a))),
      );
      p.m('floor').box([-0.42, 0, -0.12], [0.42, 0.02, 0.12], hex(0x8a8a8a));
    },
  },
  {
    name: 'door_glass',
    build: (p) => {
      p.m('paint').box([-H, 0, -0.06], [H, 0.08, 0.06], FRAME);
      p.m('paint').box([-H, DOOR_H, -0.06], [H, WALL_H, 0.06], FRAME);
      for (const x of [-H, -0.03, 0.44])
        p.m('paint').box([x, 0.08, -0.06], [x + 0.06, DOOR_H, 0.06], FRAME);
      p.m('glass').box([-0.44, 0.08, -0.015], [0.44, DOOR_H, 0.015], WHITE);
      for (const x of [-0.12, 0.08])
        p.m('metal').box([x, 0.45, 0.02], [x + 0.04, 0.75, 0.05], hex(0xe0e0e0));
    },
  },
  {
    name: 'door_double',
    build: (p) => {
      doorSlab(p, 0x9a6a42, null);
      p.m('paint').box([-0.01, 0, -0.06], [0.01, DOOR_H, 0.06], hex(0x2a221c));
      p.m('metal').box([-0.14, 0.5, 0.05], [-0.05, 0.53, 0.07], hex(0xd8c070));
    },
  },
  { name: 'window_glass', build: (p) => glassPane(p, false) },
  { name: 'glass_cut', build: (p) => glassPane(p, true) },
  {
    name: 'stairs_up',
    build: (p) => {
      const steps = 6;
      for (let i = 0; i < steps; i++) {
        const z0 = H - (i + 1) / steps;
        p.m('concrete').box(
          [-0.42, 0, z0],
          [0.42, ((i + 1) / steps) * 0.6, z0 + 1 / steps],
          WHITE,
          { ny: null },
        );
        p.m('paint').box(
          [-0.42, ((i + 1) / steps) * 0.6, z0 + 1 / steps - 0.03],
          [0.42, ((i + 1) / steps) * 0.6 + 0.01, z0 + 1 / steps],
          hex(0xe8c040),
        );
      }
      for (const x of [-0.46, 0.42])
        p.m('metal').box([x, 0, -H], [x + 0.04, 0.95, H], hex(0x707680), { ny: null });
    },
  },
  {
    name: 'stairs_down',
    build: (p) => {
      p.m('paint').box([-H, -0.02, -H], [H, 0, H], hex(0x14161a));
      for (let i = 0; i < 4; i++)
        p.m('concrete').box(
          [-0.42, -0.02 - i * 0.12, -H + i * 0.25],
          [0.42, -i * 0.12, -H + (i + 1) * 0.25],
          hex(0x9a9a9a),
        );
      for (const x of [-0.5, 0.46]) p.m('metal').box([x, 0, -H], [x + 0.04, 0.5, H], hex(0x707680));
      p.m('metal').box([-0.5, 0.46, H - 0.04], [0.5, 0.5, H], hex(0x707680));
    },
  },
  {
    name: 'stair_rail',
    build: (p) => {
      p.m('metal').box([-H, 0.48, -0.02], [H, 0.52, 0.02], hex(0x8a9099));
      for (const x of [-0.45, 0, 0.45])
        p.m('metal').box([x - 0.02, 0, -0.02], [x + 0.02, 0.48, 0.02], hex(0x707680));
    },
  },
  {
    name: 'ceiling_light',
    build: (p) => {
      p.m('paint').box([-0.3, 1.24, -0.12], [0.3, 1.28, 0.12], hex(0xcfcfcf));
      p.m('light').box([-0.27, 1.22, -0.09], [0.27, 1.24, 0.09], hex(0xfff2d0), { py: null });
    },
  },
  {
    name: 'roof_parapet',
    build: (p) => {
      p.m('concrete').box([-H, 0, -0.12], [H, 0.45, 0.12], WHITE);
      p.m('metal').box([-H, 0.45, -0.14], [H, 0.48, 0.14], hex(0x9aa0a8));
    },
  },
  {
    name: 'roof_vent',
    build: (p) => {
      p.m('metal').cylinder(0.12, 0, 0.35, 8, hex(0xb0b6be));
      p.m('metal').loft(
        [
          { y: 0.35, rx: 0.2 },
          { y: 0.42, rx: 0.08 },
          { y: 0.44, rx: 0 },
        ],
        8,
        hex(0x9aa0a8),
      );
    },
  },
  {
    name: 'roof_ac_unit',
    build: (p) => {
      p.m('metal').box([-0.4, 0, -0.3], [0.4, 0.55, 0.3], hex(0xc8ccd0));
      p.m('paint').cylinder(0.2, 0.55, 0.56, 10, hex(0x2a2e34));
      for (let i = 0; i < 5; i++)
        p.m('paint').box(
          [-0.4 + i * 0.16 + 0.02, 0.08, 0.3],
          [-0.4 + i * 0.16 + 0.12, 0.45, 0.31],
          hex(0x5c6066),
        );
    },
  },
  {
    name: 'helipad',
    build: (p) => {
      p.m('concrete').cylinder(1.2, 0, 0.04, 16, hex(0x6a6e72));
      p.m('paint').loft(
        [
          { y: 0.041, rx: 1.1 },
          { y: 0.041, rx: 1.0 },
        ],
        16,
        hex(0xe8c040),
        { caps: false },
      );
      p.m('paint').box([-0.35, 0.04, -0.4], [-0.22, 0.045, 0.4], WHITE);
      p.m('paint').box([0.22, 0.04, -0.4], [0.35, 0.045, 0.4], WHITE);
      p.m('paint').box([-0.22, 0.04, -0.06], [0.22, 0.045, 0.06], WHITE);
    },
  },
  {
    name: 'dock_bollard',
    build: (p) => {
      p.m('metal').loft(
        [
          { y: 0, rx: 0.12 },
          { y: 0.25, rx: 0.08 },
          { y: 0.3, rx: 0.13 },
          { y: 0.34, rx: 0.12 },
        ],
        8,
        hex(0x2f3338),
      );
    },
  },
  {
    name: 'fence_section',
    build: (p) => {
      for (const x of [-0.48, 0.44])
        p.m('metal').box([x, 0, -0.03], [x + 0.04, 1.0, 0.03], hex(0x70767e));
      for (let i = 0; i < 6; i++)
        p.m('metal').box(
          [-0.44, 0.1 + i * 0.16, -0.01],
          [0.44, 0.12 + i * 0.16, 0.01],
          hex(0x8a9098),
        );
    },
  },
];

/** Walls and floors first, then openings, stairs and roof parts (the kit.glb node order). */
export const ARCH_PIECES: readonly PieceDef[] = [...WALL_PIECES, ...OPENINGS];
