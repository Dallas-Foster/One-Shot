// Low-res PS2-style textures (64–128 px), ordered-dithered to a few levels per channel. Kept light
// and fairly neutral: the models tint them with vertex colours and the level with material colour.
import { createImage, ditherChannel, type Image } from './lib/png';
import { makeRand, valueNoise2 } from './lib/rng';

type Rgb = readonly [number, number, number];
type Shader = (x: number, y: number) => Rgb;

const LEVELS = 24; // per channel, before the PS2 pass quantises further

function paint(size: number, shader: Shader): Image {
  const img = createImage(size, size, 3);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const c = shader(x, y);
      const o = (y * size + x) * 3;
      for (let k = 0; k < 3; k++) img.data[o + k] = ditherChannel(c[k] ?? 0, x, y, LEVELS);
    }
  return img;
}

const lerp = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const mulc = (a: Rgb, f: number): Rgb => [a[0] * f, a[1] * f, a[2] * f];

/** Fractal noise wrapping at `size` pixels. */
function fbm(seed: number, size: number, base: number): (x: number, y: number) => number {
  const octaves = [base, base * 2, base * 4].map((p, i) => ({
    n: valueNoise2(seed + i, p),
    p,
    w: 1 / (i + 1),
  }));
  const total = octaves.reduce((s, o) => s + o.w, 0);
  return (x, y) =>
    octaves.reduce((s, o) => s + o.n((x / size) * o.p, (y / size) * o.p) * o.w, 0) / total;
}

export const TEXTURES: Readonly<Record<string, () => Image>> = {
  /** Painted plaster with a faint skim texture. */
  wall: () => {
    const n = fbm(11, 64, 4);
    return paint(64, (x, y) => mulc([214, 206, 190], 0.86 + n(x, y) * 0.22 - (y === 63 ? 0.1 : 0)));
  },
  /** Two-by-two terrazzo-ish tiles with grout lines. */
  floor: () => {
    const r = makeRand(5);
    const speck = Array.from({ length: 64 * 64 }, () => r());
    const n = fbm(12, 64, 4);
    return paint(64, (x, y) => {
      if (x % 32 === 0 || y % 32 === 0) return [120, 116, 110];
      const tile = ((x >> 5) + (y >> 5)) % 2 === 0 ? 1 : 0.93;
      const s = speck[y * 64 + x] ?? 0;
      const base = mulc([196, 190, 178], tile * (0.92 + n(x, y) * 0.12));
      return s > 0.93 ? mulc(base, 0.72) : s < 0.03 ? mulc(base, 1.12) : base;
    });
  },
  /** Brushed steel with rivets in the corners. */
  metal: () => {
    const r = makeRand(9);
    const rows = Array.from({ length: 64 }, () => r());
    return paint(64, (x, y) => {
      const brush = 0.85 + (rows[y] ?? 0) * 0.15 + Math.sin((x + (rows[y] ?? 0) * 40) * 0.4) * 0.02;
      const rivet = [6, 57].some((cx) => [6, 57].some((cy) => (x - cx) ** 2 + (y - cy) ** 2 <= 4));
      if (rivet) return x < 32 === y < 32 ? [230, 234, 238] : [120, 126, 134];
      const seam = x === 0 || y === 0;
      return mulc([168, 174, 182], seam ? 0.7 : brush);
    });
  },
  /** White marble with grey veins. */
  marble: () => {
    const warp = fbm(21, 128, 3);
    const fine = fbm(22, 128, 8);
    return paint(128, (x, y) => {
      const v = Math.abs(Math.sin((x * 0.05 + y * 0.03 + warp(x, y) * 7) * Math.PI));
      const vein = Math.pow(1 - v, 9);
      const base = lerp([236, 234, 228], [210, 208, 204], fine(x, y));
      return lerp(base, [96, 98, 104], Math.min(1, vein * 1.2));
    });
  },
  /** Tinted glass with diagonal highlights (used with alpha blending). */
  glass: () =>
    paint(64, (x, y) => {
      const d = (x + y) % 64;
      const streak = d < 4 || (d > 18 && d < 21) ? 1 : 0;
      const edge = x < 2 || y < 2 || x > 61 || y > 61 ? 1 : 0;
      return lerp([120, 196, 206], [235, 250, 255], Math.max(streak * 0.7, edge * 0.5));
    }),
  /** Wood planks for doors, desks and crates. */
  wood: () => {
    const grain = fbm(31, 64, 4);
    return paint(64, (x, y) => {
      const plank = Math.floor(y / 16);
      const ring = Math.sin((x * 0.15 + grain(x, y) * 6 + plank * 3) * Math.PI) * 0.5 + 0.5;
      const gap = y % 16 === 0 ? 0.55 : 1;
      return mulc(lerp([150, 98, 58], [116, 72, 40], ring), gap * (0.95 + (plank % 2) * 0.06));
    });
  },
  /** Bank-lobby carpet: teal with a diamond weave. */
  carpet: () => {
    const n = fbm(41, 64, 8);
    return paint(64, (x, y) => {
      const d = (Math.abs((x % 16) - 8) + Math.abs((y % 16) - 8)) % 8;
      const motif = d === 0 ? 1.25 : 1;
      return mulc([38, 92, 96], motif * (0.85 + n(x, y) * 0.3));
    });
  },
  /** Bare concrete for back rooms and the roof. */
  concrete: () => {
    const n = fbm(51, 64, 6);
    const r = makeRand(52);
    const pits = Array.from({ length: 64 * 64 }, () => r());
    return paint(64, (x, y) =>
      mulc([150, 150, 146], 0.82 + n(x, y) * 0.24 - ((pits[y * 64 + x] ?? 0) > 0.97 ? 0.2 : 0)),
    );
  },
};
