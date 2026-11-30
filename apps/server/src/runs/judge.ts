// Re-simulating a claimed run and comparing it with the claim (docs/spec-server.md "Jobs:
// Validation"). Pure: no database, no clock. Used by jobs/validate.ts, POST /runs/dry and
// tools/replay-check.ts.
import type { SplitsJson } from '@one-job/shared';
import {
  replay,
  type Building,
  type CreateOpts,
  type ReplayResult,
  type Splits,
} from '@one-job/sim';
import { serveBuilding } from '../weeks/served-building';

// The shared zod schema and the sim type must describe the same splits.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const splitsMatchSim: Same<SplitsJson, Splits> = true;
void splitsMatchSim;

export interface Claim {
  score: number;
  ticks: number;
  /** Ranked runs claim a final hash; dry runs do not. */
  hash?: number;
}

export type Verdict =
  { ok: true; result: ReplayResult } | { ok: false; reason: string; result: ReplayResult | null };

/**
 * The building a ranked run plays. The ranked window opens on Friday, after every floor and
 * the getaway have unlocked, so this is the stored version served with nothing sealed: the
 * same JSON GET /building/:weekId returns during the window.
 */
export function rankedBuilding(b: Building): Building {
  return serveBuilding(b, { unlockedFloors: b.floors.length, getawayOpen: true });
}

export function rankedOpts(b: Building, seed: number, entry: number): CreateOpts {
  return { seed, entry, unlockedFloors: b.floors.length, mode: 'ranked' };
}

/**
 * Replays `inputs` and checks the run ended with the claimed score, ticks and (if claimed) hash.
 * A run that has not ended when the inputs run out never matches, even with a claim of 0.
 */
export function judge(b: Building, opts: CreateOpts, inputs: string, claim: Claim): Verdict {
  let result: ReplayResult;
  try {
    result = replay(b, opts, inputs);
  } catch (err) {
    return { ok: false, reason: `replay failed: ${errorText(err)}`, result: null };
  }
  const reason = mismatch(result, claim);
  return reason === null ? { ok: true, result } : { ok: false, reason, result };
}

/** Judge a ranked run against the week's stored building version. */
export function judgeRanked(
  stored: Building,
  run: { seed: number; entry: number; inputs: string },
  claim: Required<Claim>,
): Verdict {
  return judge(rankedBuilding(stored), rankedOpts(stored, run.seed, run.entry), run.inputs, claim);
}

function mismatch(r: ReplayResult, claim: Claim): string | null {
  if (r.splits.end === null) return `run did not end (inputs stop at tick ${r.ticks})`;
  const diffs: string[] = [];
  if (r.score !== claim.score) diffs.push(`score ${r.score} ≠ claimed ${claim.score}`);
  if (r.ticks !== claim.ticks) diffs.push(`ticks ${r.ticks} ≠ claimed ${claim.ticks}`);
  if (claim.hash !== undefined && r.finalHash !== claim.hash) {
    diffs.push(`hash ${r.finalHash} ≠ claimed ${claim.hash}`);
  }
  return diffs.length === 0 ? null : diffs.join(', ');
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
