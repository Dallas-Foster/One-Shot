import { describe, expect, it } from 'vitest';
import { createRng, nextInt, nextU32, xorshift32 } from '../src/rng';

const MASK = 0xffff_ffffn;

/** Independent BigInt implementation of one xorshift32 step (13/17/5). */
function referenceStep(x: bigint): bigint {
  x ^= (x << 13n) & MASK;
  x ^= x >> 17n;
  x ^= (x << 5n) & MASK;
  return x;
}

function draw(seed: number, n: number): number[] {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => nextU32(rng));
}

describe('xorshift32', () => {
  it('matches the hand-computed first step from state 1', () => {
    // 1 ^ (1 << 13) = 8193; ^ (8193 >>> 17) = 8193; ^ (8193 << 5) = 270369
    expect(xorshift32(1)).toBe(270369);
  });

  it('matches a BigInt reference for 10,000 steps and never returns 0', () => {
    let x = 0x6d2b79f5;
    let ref = BigInt(x);
    for (let i = 0; i < 10_000; i++) {
      x = xorshift32(x);
      ref = referenceStep(ref);
      expect(BigInt(x)).toBe(ref);
      expect(x).not.toBe(0);
    }
  });

  it('returns unsigned 32-bit values for states with the top bit set', () => {
    const out = xorshift32(0xffff_ffff);
    expect(out).toBeGreaterThan(0);
    expect(out).toBeLessThanOrEqual(0xffff_ffff);
    expect(BigInt(out)).toBe(referenceStep(0xffff_ffffn));
  });
});

describe('createRng', () => {
  it('produces stable initial states (golden)', () => {
    expect(createRng(1).state).toBe(1364076727);
    expect(createRng(12345).state).toBe(1011272156);
  });

  it('never starts at state 0, even for seed 0', () => {
    expect(createRng(0).state).toBe(0x6d2b79f5);
  });

  it('reads the seed as a uint32', () => {
    expect(createRng(-1).state).toBe(createRng(0xffff_ffff).state);
    expect(createRng(2 ** 32 + 5).state).toBe(createRng(5).state);
  });

  it('gives different sequences for neighbouring seeds', () => {
    expect(draw(1, 4)).not.toEqual(draw(2, 4));
    expect(draw(1, 1)[0]).not.toBe(draw(2, 1)[0]);
  });
});

describe('nextU32', () => {
  it('is stable for a fixed seed (golden sequence)', () => {
    expect(draw(12345, 8)).toEqual([
      1255823138, 134017181, 2752287018, 4077948414, 3074992521, 3980578325, 612810485, 2555677817,
    ]);
    expect(draw(0, 3)).toEqual([1085196063, 2447379481, 2618286376]);
  });

  it('repeats exactly for the same seed', () => {
    expect(draw(987654321, 1000)).toEqual(draw(987654321, 1000));
  });

  it('stores the returned value as the new state', () => {
    const rng = createRng(7);
    const v = nextU32(rng);
    expect(rng.state).toBe(v);
  });
});

describe('nextInt', () => {
  it('is stable for a fixed seed (golden sequence)', () => {
    const rng = createRng(12345);
    const values = Array.from({ length: 12 }, () => nextInt(rng, 100));
    expect(values).toEqual([37, 80, 17, 13, 20, 24, 84, 16, 99, 9, 9, 28]);
  });

  it('always returns 0 for max 1', () => {
    const rng = createRng(3);
    for (let i = 0; i < 100; i++) expect(nextInt(rng, 1)).toBe(0);
  });

  it('stays in [0, max) and is an integer', () => {
    const rng = createRng(42);
    for (const max of [2, 3, 7, 360, 1000, 0xffff_ffff]) {
      for (let i = 0; i < 500; i++) {
        const v = nextInt(rng, max);
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(max);
      }
    }
  });

  it('is roughly uniform', () => {
    const rng = createRng(2026);
    const buckets = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60_000; i++) {
      const b = nextInt(rng, 6);
      buckets[b] = (buckets[b] ?? 0) + 1;
    }
    for (const count of buckets) {
      expect(count).toBeGreaterThan(9_500);
      expect(count).toBeLessThan(10_500);
    }
  });

  it('rejects invalid max values', () => {
    const rng = createRng(1);
    for (const max of [0, -1, 1.5, Number.NaN, 2 ** 32, Number.POSITIVE_INFINITY]) {
      expect(() => nextInt(rng, max)).toThrow(RangeError);
    }
  });
});
