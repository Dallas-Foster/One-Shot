// Seeded PRNG for the asset generators (mulberry32), so every run writes byte-identical files.
// Tools only: the sim has its own rng.ts.

export type Rand = () => number;

/** Uniform floats in [0, 1) from a 32-bit seed. */
export function makeRand(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Value noise on an integer lattice, smoothly interpolated, wrapping every `period` cells. */
export function valueNoise2(seed: number, period: number): (x: number, y: number) => number {
  const r = makeRand(seed);
  const grid: number[] = [];
  for (let i = 0; i < period * period; i++) grid.push(r());
  const at = (x: number, y: number): number => {
    const ix = ((x % period) + period) % period;
    const iy = ((y % period) + period) % period;
    return grid[iy * period + ix] ?? 0;
  };
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  return (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const fy = smooth(y - y0);
    const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
    const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}
