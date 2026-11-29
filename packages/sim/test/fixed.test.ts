import { describe, expect, it } from 'vitest';
import {
  angleOf,
  clamp,
  COS,
  cosDeg,
  dist2,
  dot,
  isqrt,
  normDeg,
  sign,
  SIN,
  sinDeg,
  TRIG_SCALE,
} from '../src/fixed';
import { createRng, nextInt } from '../src/rng';
import { DIR_DX, DIR_DY, DIR_FACING } from '../src/movement';

// Math.cos/sin are banned in packages/sim (tests included), so the tables are checked here
// by their properties; tools/test/trig-tables.test.ts compares them with Math.cos/sin.

function at(table: readonly number[], deg: number): number {
  const v = table[deg];
  if (v === undefined) throw new Error(`no entry for ${deg}°`);
  return v;
}

/** Exact floor(√n) check with BigInt, valid beyond 2^53. */
function isFloorSqrt(r: number, n: number): boolean {
  const R = BigInt(r);
  const N = BigInt(n);
  return R * R <= N && (R + 1n) * (R + 1n) > N;
}

describe('COS / SIN tables', () => {
  it('have 360 integer entries within ±TRIG_SCALE', () => {
    for (const table of [COS, SIN]) {
      expect(table).toHaveLength(360);
      for (const v of table) {
        expect(Number.isInteger(v)).toBe(true);
        expect(Object.is(v, -0)).toBe(false);
        expect(Math.abs(v)).toBeLessThanOrEqual(TRIG_SCALE);
      }
    }
  });

  it('hit the exact landmark values', () => {
    expect([0, 90, 180, 270].map((d) => at(COS, d))).toEqual([1000, 0, -1000, 0]);
    expect([0, 90, 180, 270].map((d) => at(SIN, d))).toEqual([0, 1000, 0, -1000]);
    expect([30, 45, 60].map((d) => at(COS, d))).toEqual([866, 707, 500]);
    expect([30, 45, 60].map((d) => at(SIN, d))).toEqual([500, 707, 866]);
  });

  it('have the expected symmetries', () => {
    for (let d = 0; d < 360; d++) {
      expect(at(SIN, d)).toBe(at(COS, normDeg(90 - d))); // sin d = cos(90 − d)
      expect(at(COS, d)).toBe(at(COS, normDeg(-d))); // cos is even
      expect(at(SIN, d)).toBe(-at(SIN, normDeg(-d)) + 0); // sin is odd
      expect(at(COS, normDeg(d + 180))).toBe(-at(COS, d) + 0);
    }
  });

  it('keep cos² + sin² within rounding of TRIG_SCALE²', () => {
    for (let d = 0; d < 360; d++) {
      const c = at(COS, d);
      const s = at(SIN, d);
      // Each entry is off by at most 0.5, so the sum is off by at most
      // |c| + |s| + 0.5 <= 1000 × √2 + 0.5 ≈ 1414.7 (worst near 45°).
      expect(Math.abs(c * c + s * s - TRIG_SCALE * TRIG_SCALE)).toBeLessThanOrEqual(1415);
    }
  });

  it('cos never increases from 0° to 180°', () => {
    for (let d = 1; d <= 180; d++) expect(at(COS, d)).toBeLessThanOrEqual(at(COS, d - 1));
  });
});

describe('normDeg, cosDeg, sinDeg', () => {
  it('maps any integer angle to 0–359', () => {
    expect([0, 359, 360, 361, 720, -1, -90, -360, -361, -720].map(normDeg)).toEqual([
      0, 359, 0, 1, 0, 359, 270, 0, 359, 0,
    ]);
    expect(Object.is(normDeg(-360), 0)).toBe(true);
  });

  it('reads the tables for out-of-range angles', () => {
    expect(cosDeg(-90)).toBe(0);
    expect(sinDeg(-90)).toBe(-1000);
    expect(cosDeg(405)).toBe(707);
    expect(sinDeg(450)).toBe(1000);
    expect(cosDeg(-180)).toBe(-1000);
  });
});

describe('isqrt', () => {
  it('handles 0 and 1', () => {
    expect(isqrt(0)).toBe(0);
    expect(isqrt(1)).toBe(1);
  });

  it('matches brute force for every n up to 100,000', () => {
    let r = 0;
    for (let n = 0; n <= 100_000; n++) {
      while ((r + 1) * (r + 1) <= n) r++;
      expect(isqrt(n)).toBe(r);
    }
  });

  it('is exact on perfect squares and their neighbours', () => {
    for (const k of [2, 3, 10, 1000, 4096, 65_535, 65_536, 1_000_000, 2 ** 26, 94_906_265]) {
      expect(isqrt(k * k)).toBe(k);
      expect(isqrt(k * k - 1)).toBe(k - 1);
      expect(isqrt(k * k + 1)).toBe(k);
    }
  });

  it('is exact on large values up to Number.MAX_SAFE_INTEGER', () => {
    expect(isqrt(Number.MAX_SAFE_INTEGER)).toBe(94_906_265);
    expect(isqrt(2 ** 52)).toBe(2 ** 26);
    expect(isqrt(2 ** 53 - 2)).toBe(94_906_265);
    // Squared distance across a 256-tile building, the largest the sim will see.
    const far = dist2(0, 0, 256_000, 256_000);
    expect(isFloorSqrt(isqrt(far), far)).toBe(true);
    for (let n = Number.MAX_SAFE_INTEGER; n > Number.MAX_SAFE_INTEGER - 2000; n -= 7) {
      expect(isFloorSqrt(isqrt(n), n)).toBe(true);
    }
    for (let n = 1; n < Number.MAX_SAFE_INTEGER / 3; n = n * 3 + 1) {
      expect(isFloorSqrt(isqrt(n), n)).toBe(true);
    }
  });

  it('rejects negative, fractional and unsafe input', () => {
    for (const n of [-1, 1.5, Number.NaN, 2 ** 53, Number.POSITIVE_INFINITY]) {
      expect(() => isqrt(n)).toThrow(RangeError);
    }
  });
});

describe('clamp', () => {
  it('limits to the range and passes values inside it through', () => {
    expect(clamp(-5, 0, 100)).toBe(0);
    expect(clamp(150, 0, 100)).toBe(100);
    expect(clamp(42, 0, 100)).toBe(42);
    expect(clamp(0, 0, 100)).toBe(0);
    expect(clamp(100, 0, 100)).toBe(100);
    expect(clamp(7, 7, 7)).toBe(7);
    expect(clamp(-3, -10, -1)).toBe(-3);
  });
});

describe('sign', () => {
  it('returns −1, 0 or 1 and never −0', () => {
    expect(sign(-42)).toBe(-1);
    expect(sign(42)).toBe(1);
    expect(sign(0)).toBe(0);
    expect(Object.is(sign(-0), 0)).toBe(true);
    expect(sign(Number.MIN_SAFE_INTEGER)).toBe(-1);
  });
});

describe('dot', () => {
  it('computes ax·bx + ay·by', () => {
    expect(dot(1, 0, 0, 1)).toBe(0);
    expect(dot(3, 4, 3, 4)).toBe(25);
    expect(dot(2, -3, -4, 5)).toBe(-23);
    expect(dot(1000, 0, cosDeg(45), sinDeg(45))).toBe(707_000);
  });
});

describe('dist2', () => {
  it('computes the squared distance, symmetric in its points', () => {
    expect(dist2(0, 0, 3000, 4000)).toBe(25_000_000);
    expect(dist2(3000, 4000, 0, 0)).toBe(25_000_000);
    expect(dist2(-1, -1, 2, 3)).toBe(25);
    expect(dist2(5, 5, 5, 5)).toBe(0);
    expect(isqrt(dist2(0, 0, 3000, 4000))).toBe(5000);
  });
});

describe('angleOf', () => {
  /**
   * Is table direction a angularly at least as near to (dx, dy) as table direction b?
   * Compares |cross| / dot by cross-multiplying; a direction 90° or more away is never nearer.
   */
  function nearerOrEqual(dx: number, dy: number, a: number, b: number): boolean {
    const da = dot(dx, dy, cosDeg(a), sinDeg(a));
    const db = dot(dx, dy, cosDeg(b), sinDeg(b));
    if (da <= 0) return db <= 0;
    if (db <= 0) return true;
    const ca = Math.abs(dx * sinDeg(a) - dy * cosDeg(a));
    const cb = Math.abs(dx * sinDeg(b) - dy * cosDeg(b));
    return ca * db <= cb * da;
  }

  it('gives exact angles on the axes and diagonals', () => {
    expect(angleOf(0, 0)).toBe(0);
    expect(angleOf(5, 0)).toBe(0);
    expect(angleOf(0, 5)).toBe(90);
    expect(angleOf(-5, 0)).toBe(180);
    expect(angleOf(0, -5)).toBe(270);
    expect(angleOf(3, 3)).toBe(45);
    expect(angleOf(-3, 3)).toBe(135);
    expect(angleOf(-3, -3)).toBe(225);
    expect(angleOf(3, -3)).toBe(315);
  });

  it('agrees with the movement direction facings', () => {
    for (let d = 1; d <= 8; d++) {
      expect(angleOf(DIR_DX[d] ?? 0, DIR_DY[d] ?? 0)).toBe(DIR_FACING[d]);
    }
  });

  it('round-trips every table angle for long vectors', () => {
    for (let d = 0; d < 360; d++) {
      expect(angleOf(cosDeg(d) * 10, sinDeg(d) * 10)).toBe(d);
    }
  });

  it('picks the nearest table direction for random vectors (brute force over 0–359)', () => {
    const rng = createRng(45);
    for (let i = 0; i < 2000; i++) {
      const dx = nextInt(rng, 40_001) - 20_000;
      const dy = nextInt(rng, 40_001) - 20_000;
      const a = angleOf(dx, dy);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(360);
      for (let d = 0; d < 360; d++) {
        if (!nearerOrEqual(dx, dy, a, d)) throw new Error(`(${dx}, ${dy}): ${d}° beats ${a}°`);
      }
    }
  });

  it('handles vectors longer than a floor without overflow', () => {
    expect(angleOf(256_000, 0)).toBe(0);
    expect(angleOf(256_000, 256_000)).toBe(45);
    expect(angleOf(1, 200_000)).toBe(90);
    expect(angleOf(-200_000, 1)).toBe(180);
    expect(angleOf(cosDeg(37) * 300, sinDeg(37) * 300)).toBe(37);
  });
});
