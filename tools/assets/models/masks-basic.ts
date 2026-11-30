// The default mask and the four Loot masks: balaclava, hockey, paper bag, clown, welder.
import { makeRand } from '../lib/rng';
import { rotY, rotZ, translate } from '../lib/mat';
import { MeshBuilder, hex, shade } from '../lib/mesh';
import { banded, decal, onShell, shell, shellRings, spot } from './mask-parts';

const INK = hex(0x16161a);
const SKIN_SHADOW = hex(0x8a6448);

export function balaclava(mb: MeshBuilder): void {
  const rings = shellRings(0.007);
  const knit = hex(0x2c2d33);
  shell(mb, rings, 16, (ring, a) => {
    if (ring === 4 && Math.abs(a) < 45) return SKIN_SHADOW; // eye slot
    if (ring === 2 && Math.abs(a) < 12) return shade(SKIN_SHADOW, 0.7); // mouth
    return banded(knit, ring, 0.12);
  });
  // Ribbed hem at the neck.
  mb.loft(
    [
      { y: -0.045, rx: 0.062, rz: 0.068, cz: 0.004 },
      { y: -0.02, rx: 0.07, rz: 0.076, cz: 0.004 },
    ],
    16,
    shade(knit, 0.8),
    { caps: false },
  );
}

export function hockey(mb: MeshBuilder): void {
  const rings = shellRings(0.016).slice(0, 8);
  const plate = hex(0xe9e5d8);
  shell(mb, rings, 12, (ring) => shade(plate, 1 - ring * 0.012), { arc: 200, caps: false });
  const at = onShell(rings, 0.006);
  for (const s of [1, -1]) {
    spot(mb, s * 22, 0.096, 0.02, 0.013, at(s * 22, 0.096), INK); // eyes
    decal(mb, s * 40, 0.13, 0.012, 0.05, at(s * 40, 0.13), hex(0xe8742c)); // chevrons
    decal(mb, s * 50, 0.12, 0.012, 0.045, at(s * 50, 0.12), hex(0x2aa198));
    for (let k = 0; k < 3; k++)
      spot(mb, s * (8 + k * 9), 0.03 - k * 0.006, 0.005, 0.005, at(s * (8 + k * 9), 0.03), INK);
  }
  spot(mb, 0, 0.045, 0.006, 0.006, at(0, 0.045), INK);
  // Strap round the back of the head.
  mb.loft(
    [
      { y: 0.09, rx: 0.088, rz: 0.094 },
      { y: 0.105, rx: 0.088, rz: 0.094 },
    ],
    16,
    hex(0x222222),
    { caps: false, arc: 170, startDeg: 95 },
  );
}

export function paperBag(mb: MeshBuilder): void {
  const r = makeRand(31);
  const kraft = hex(0xb48d5c);
  const W = 0.1;
  const D = 0.1;
  const y0 = -0.06;
  const y1 = 0.215;
  const cols = 4;
  const rows = 6;
  const jitter = (): number => (r() - 0.5) * 0.008;
  // Four crumpled walls as jittered grids (shared edges stay closed: jitter is keyed by grid point).
  const grid = new Map<string, number>();
  const j = (k: string): number => {
    const v = grid.get(k);
    if (v !== undefined) return v;
    const n = jitter();
    grid.set(k, n);
    return n;
  };
  for (let face = 0; face < 4; face++) {
    mb.with(rotY(face * 90), () => {
      for (let cy = 0; cy < rows; cy++)
        for (let cx = 0; cx < cols; cx++) {
          const p = (i: number, k: number): [number, number, number] => {
            const x = -W + (2 * W * i) / cols;
            const y = y0 + ((y1 - y0) * k) / rows;
            const edge = i === 0 || i === cols;
            return [x, y, D + (edge ? 0 : j(`${face}:${i}:${k}`))];
          };
          const col = shade(kraft, 0.9 + r() * 0.16 - (face === 2 ? 0.08 : 0));
          mb.quad(p(cx, cy), p(cx + 1, cy), p(cx + 1, cy + 1), p(cx, cy + 1), col);
        }
    });
  }
  // Folded top.
  for (let i = 0; i < 4; i++)
    for (let k = 0; k < 4; k++) {
      const x0 = -W + (2 * W * i) / 4;
      const z0 = -D + (2 * D * k) / 4;
      const s = (2 * W) / 4;
      mb.quad(
        [x0, y1, z0 + s],
        [x0 + s, y1, z0 + s],
        [x0 + s, y1, z0],
        [x0, y1, z0],
        shade(kraft, 0.95 + r() * 0.1),
      );
    }
  // Zigzag cut at the bottom edge, front and back.
  for (const z of [D + 0.0005, -D - 0.0005]) {
    for (let i = 0; i < 8; i++) {
      const x = -W + (2 * W * i) / 8;
      const w = (2 * W) / 8;
      const front = z > 0;
      const a: [number, number, number] = [x, y0, z];
      const b: [number, number, number] = [x + w, y0, z];
      const c: [number, number, number] = [x + w / 2, y0 - 0.012, z];
      if (front) mb.tri(a, c, b, shade(kraft, 0.85));
      else mb.tri(b, c, a, shade(kraft, 0.85));
    }
  }
  const fz = D + 0.003;
  mb.with(translate(0.036, 0, 0), () => spot(mb, 0, 0.1, 0.016, 0.012, fz, INK));
  mb.with(translate(-0.036, 0, 0), () => spot(mb, 0, 0.1, 0.016, 0.012, fz, INK));
  decal(mb, 0, 0.035, 0.06, 0.006, fz, hex(0x3a2a1a)); // drawn-on grin
}

export function clown(mb: MeshBuilder): void {
  const rings = shellRings(0.008);
  const face = hex(0xf2eee6);
  shell(mb, rings, 12, (ring, a) =>
    ring >= 6 && Math.abs(a) > 40 ? hex(0x1b9b8f) : shade(face, 1 - ring * 0.01),
  );
  const at = onShell(rings, 0.005);
  for (const s of [1, -1]) {
    spot(mb, s * 22, 0.1, 0.014, 0.022, at(s * 22, 0.1), hex(0x2f6fd0)); // painted diamonds
    spot(mb, s * 22, 0.1, 0.006, 0.006, at(s * 22, 0.1) + 0.001, INK);
    // Hair tufts.
    for (let k = 0; k < 3; k++) {
      mb.with(translate(s * (0.09 + k * 0.006), 0.07 + k * 0.035, -0.02 - k * 0.012), () =>
        mb.sphere(0.04, 0.034, 0.04, 6, 4, k === 1 ? hex(0xd0367a) : hex(0x1b9b8f)),
      );
    }
  }
  mb.with(translate(0, 0.07, 0.1), () => mb.sphere(0.024, 0.024, 0.024, 8, 4, hex(0xd9282f))); // nose
  decal(mb, 0, 0.035, 0.07, 0.014, at(0, 0.035), hex(0xd9282f)); // grin
  decal(mb, 0, 0.035, 0.05, 0.004, at(0, 0.035) + 0.001, INK);
}

export function welder(mb: MeshBuilder): void {
  const rings = shellRings(0.016, 0.01);
  const shellCol = hex(0x40444b);
  shell(mb, rings, 12, (ring) => banded(shellCol, ring, 0.06));
  const at = onShell(rings, 0.004);
  // Visor frame and green glass.
  const z = at(0, 0.095);
  mb.box([-0.065, 0.06, z - 0.01], [0.065, 0.13, z + 0.006], hex(0x23262b));
  mb.box([-0.055, 0.07, z + 0.006], [0.055, 0.12, z + 0.01], hex(0x1d5c40), { nz: null });
  mb.box([-0.07, 0.0, z - 0.02], [0.07, 0.05, z], shade(shellCol, 0.9)); // chin guard
  for (const s of [1, -1]) {
    mb.with(translate(s * 0.1, 0.1, 0), () =>
      mb.with(rotZ(90), () =>
        mb.loft(
          [
            { y: -0.012, rx: 0.02 },
            { y: 0.012, rx: 0.02 },
          ],
          8,
          hex(0x8a8f96),
        ),
      ),
    );
  }
  mb.box([-0.012, 0.19, -0.04], [0.012, 0.205, 0.05], shade(shellCol, 0.8)); // ridge
}
