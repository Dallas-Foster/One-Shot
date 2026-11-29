// Seeded PRNG for the sim: xorshift32 (Marsaglia 2003, shifts 13/17/5).
// The only source of randomness allowed in packages/sim (docs/spec-sim.md rule 3).
// State is one uint32 so hash() can include it and replays reproduce it exactly.

export type Rng = { state: number };

/** Used when a seed mixes to 0, which would lock xorshift at 0 forever. */
const ZERO_SEED_STATE = 0x6d2b79f5;
/** xorshift32 has 2^32 − 1 distinct outputs (every uint32 except 0). */
const OUTPUTS = 0xffff_ffff;

/** Murmur3 finaliser: spreads nearby seeds (1, 2, 3…) so their sequences don't start alike. */
function mixSeed(seed: number): number {
  let h = seed >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** New generator. The seed is read as a uint32 (its low 32 bits). */
export function createRng(seed: number): Rng {
  const state = mixSeed(seed);
  return { state: state === 0 ? ZERO_SEED_STATE : state };
}

/** One raw xorshift32 step: nonzero uint32 in, nonzero uint32 out. */
export function xorshift32(x: number): number {
  let s = x | 0;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  return s >>> 0;
}

/** Advance the generator and return the new state, a uint32 in [1, 2^32 − 1]. */
export function nextU32(rng: Rng): number {
  rng.state = xorshift32(rng.state);
  return rng.state;
}

/**
 * Uniform integer in [0, max). max must be an integer from 1 to 2^32 − 1.
 * Rejection sampling removes modulo bias; the loop almost never repeats.
 */
export function nextInt(rng: Rng, max: number): number {
  if (!Number.isInteger(max) || max < 1 || max > OUTPUTS) {
    throw new RangeError(`nextInt max must be an integer in [1, 2^32 − 1], got ${max}`);
  }
  // xorshift never yields 0, so v = output − 1 is uniform over [0, OUTPUTS − 1].
  // Accept only the largest multiple of max below OUTPUTS.
  const limit = OUTPUTS - (OUTPUTS % max);
  let v = nextU32(rng) - 1;
  while (v >= limit) v = nextU32(rng) - 1;
  return v % max;
}
