// Kit pieces, part 1a: walls, pillars and floors.
import { rotY } from '../lib/mat';
import { hex, shade } from '../lib/mesh';
import { DOOR_H, SLAB, WALL_H, WHITE, type Piece, type PieceDef } from './kit-common';

export const SKIRT = hex(0x4a3f36);
export const TRIM = hex(0x8c8478);
export const FRAME = hex(0x5b5f66);
export const H = 0.5; // half a tile

/** Plaster block filling a whole tile, with a dark skirting band and a lighter cap. */
function block(p: Piece, height: number, mat: 'plaster' | 'concrete' | 'metal' = 'plaster'): void {
  p.m(mat).box([-H, 0.08, -H], [H, height - 0.04, H], WHITE, { ny: null });
  p.m('paint').box([-H - 0.005, 0, -H - 0.005], [H + 0.005, 0.08, H + 0.005], SKIRT, {
    ny: null,
    py: null,
  });
  p.m('paint').box([-H - 0.01, height - 0.04, -H - 0.01], [H + 0.01, height, H + 0.01], TRIM, {
    ny: null,
  });
}

/** Thin wall run along x through the tile centre, from x0 to x1. */
function run(p: Piece, x0: number, x1: number, h = WALL_H, t = 0.2): void {
  p.m('plaster').box([x0, 0.08, -t / 2], [x1, h - 0.03, t / 2], WHITE, { ny: null });
  p.m('paint').box([x0, 0, -t / 2 - 0.005], [x1, 0.08, t / 2 + 0.005], SKIRT, {
    ny: null,
    py: null,
  });
  p.m('paint').box([x0, h - 0.03, -t / 2 - 0.01], [x1, h, t / 2 + 0.01], TRIM, { ny: null });
}

function slab(p: Piece, mat: 'floor' | 'marble' | 'carpet' | 'concrete' | 'metal'): void {
  p.m(mat).box([-H, 0, -H], [H, SLAB, H], WHITE, { ny: null });
}

export const WALL_PIECES: readonly PieceDef[] = [
  { name: 'wall_block', build: (p) => block(p, WALL_H) },
  { name: 'wall_block_low', build: (p) => block(p, 0.3) },
  { name: 'wall_straight', build: (p) => run(p, -H, H) },
  {
    name: 'wall_corner',
    build: (p) => {
      run(p, -0.1, H);
      p.with(rotY(90), () => run(p, -H, 0.1));
    },
  },
  {
    name: 'wall_t',
    build: (p) => {
      run(p, -H, H);
      p.with(rotY(90), () => run(p, -H, -0.1));
    },
  },
  {
    name: 'wall_cross',
    build: (p) => {
      run(p, -H, H);
      for (const s of [0, 180]) p.with(rotY(90 + s), () => run(p, 0.1, H));
    },
  },
  {
    name: 'wall_end',
    build: (p) => {
      run(p, -H, 0.3);
      p.m('marble').box([0.25, 0, -0.14], [0.45, WALL_H + 0.04, 0.14], WHITE);
    },
  },
  { name: 'wall_half', build: (p) => run(p, -H, H, 0.65) },
  {
    name: 'wall_window',
    build: (p) => {
      run(p, -H, H, 0.45);
      p.m('plaster').box([-H, 1.05, -0.1], [H, WALL_H, 0.1], WHITE);
      p.m('glass').box([-H, 0.45, -0.02], [H, 1.05, 0.02], WHITE);
      p.m('paint').box([-H, 0.44, -0.12], [H, 0.47, 0.12], TRIM);
    },
  },
  {
    name: 'wall_doorframe',
    build: (p) => {
      run(p, -H, -0.42);
      run(p, 0.42, H);
      p.m('plaster').box([-0.42, DOOR_H, -0.1], [0.42, WALL_H, 0.1], WHITE);
      p.m('paint').box([-0.44, 0, -0.11], [-0.42, DOOR_H, 0.11], FRAME);
      p.m('paint').box([0.42, 0, -0.11], [0.44, DOOR_H, 0.11], FRAME);
    },
  },
  {
    name: 'wall_vault',
    build: (p) => {
      block(p, WALL_H, 'metal');
      for (const y of [0.35, 0.95])
        p.m('paint').box(
          [-H - 0.012, y, -H - 0.012],
          [H + 0.012, y + 0.06, H + 0.012],
          hex(0x2b2f36),
          { ny: null },
        );
    },
  },
  {
    name: 'wall_exterior',
    build: (p) => {
      block(p, WALL_H + 0.2, 'concrete');
      for (const y of [0.4, 0.9])
        p.m('paint').box(
          [-H - 0.008, y, -H - 0.008],
          [H + 0.008, y + 0.03, H + 0.008],
          shade(TRIM, 0.7),
          { ny: null },
        );
    },
  },
  {
    name: 'pillar_round',
    build: (p) => {
      p.m('marble').cylinder(0.16, 0.1, WALL_H - 0.1, 10, WHITE);
      p.m('marble').box([-0.22, 0, -0.22], [0.22, 0.1, 0.22], hex(0xd8d4cc));
      p.m('marble').box([-0.22, WALL_H - 0.1, -0.22], [0.22, WALL_H, 0.22], hex(0xd8d4cc));
    },
  },
  {
    name: 'pillar_square',
    build: (p) => p.m('plaster').box([-0.18, 0, -0.18], [0.18, WALL_H, 0.18], WHITE),
  },
  { name: 'floor_tile', build: (p) => slab(p, 'floor') },
  { name: 'floor_marble', build: (p) => slab(p, 'marble') },
  { name: 'floor_carpet', build: (p) => slab(p, 'carpet') },
  { name: 'floor_concrete', build: (p) => slab(p, 'concrete') },
  {
    name: 'floor_grate',
    build: (p) => {
      p.m('metal').box([-H, 0, -H], [H, 0.04, H], hex(0x6c7078));
      for (let i = 0; i < 8; i++)
        p.m('metal').box(
          [-H, 0.04, -H + i * 0.125 + 0.02],
          [H, SLAB, -H + i * 0.125 + 0.07],
          hex(0xa0a6ae),
          { ny: null },
        );
    },
  },
];
