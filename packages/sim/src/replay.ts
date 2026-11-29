// replay: re-simulate a run from its encoded inputs (docs/spec-sim.md, Public API).
// The server uses this to validate ranked runs; the determinism harness compares it to live runs.
import { CAUGHT_KEEP_PCT, CLEAN_ESCAPE_PCT } from './constants';
import { hash } from './hash';
import { decodeInputs } from './inputs';
import { createRun } from './run';
import { step } from './step';
import { RunStatus, type Building, type CreateOpts, type RunState, type Splits } from './types';

export type ReplayResult = {
  score: number; // thousands of dollars
  ticks: number;
  clean: boolean;
  caught: boolean;
  splits: Splits;
  finalHash: number;
};

/**
 * Score from the spec: carried value, × CLEAN_ESCAPE_PCT / 100 if escaped and clean,
 * × CAUGHT_KEEP_PCT / 100 if caught. A run that has not ended scores 0.
 */
export function runScore(s: RunState): number {
  const v = s.player.carriedValue;
  if (s.status === RunStatus.Escaped) {
    return s.clean ? Math.trunc((v * CLEAN_ESCAPE_PCT) / 100) : v;
  }
  if (s.status === RunStatus.Caught) return Math.trunc((v * CAUGHT_KEEP_PCT) / 100);
  return 0;
}

/**
 * Replay a run. Steps one input per tick until the inputs run out or the run ends; inputs after
 * the end are ignored. onTick, if given, sees the state after every step (for checkpoint hashes).
 * Throws if the inputs are malformed or the building and options are invalid.
 */
export function replay(
  b: Building,
  o: CreateOpts,
  encoded: string,
  onTick?: (s: RunState) => void,
): ReplayResult {
  const inputs = decodeInputs(encoded);
  const s = createRun(b, o);
  for (const input of inputs) {
    if (s.status !== RunStatus.Running) break;
    step(s, input);
    onTick?.(s);
  }
  return {
    score: runScore(s),
    ticks: s.tick,
    clean: s.clean,
    caught: s.status === RunStatus.Caught,
    splits: { ...s.splits },
    finalHash: hash(s),
  };
}
