// Run end, score and splits (docs/spec-sim.md, Escape, Caught, Score and Splits).
// - Escape banks everything carried; × CLEAN_ESCAPE_PCT / 100 if the run stayed clean.
// - Caught (by a guard, by police or by the tick cap) keeps CAUGHT_KEEP_PCT of the carried value.
// - Money is in thousands of dollars and divisions truncate. Ties rank the run with fewer ticks first.
// - Splits: vaultReached and vaultOpen are set by vault.ts, lastLoot by interact.ts; ending a run
//   sets end, leftInVault and lossReason ('caught', 'clean-missed' for a non-clean escape, else null).
import { CAUGHT_KEEP_PCT, CLEAN_ESCAPE_PCT, LOOT_VALUE } from './constants';
import { RunStatus, type RunState, type RunStatusCode, type SimEvent } from './types';

/** Score for a carried value and how the run ended. A run still going scores 0. */
export function scoreFor(carriedValue: number, status: RunStatusCode, clean: boolean): number {
  if (status === RunStatus.Escaped) {
    return clean ? Math.trunc((carriedValue * CLEAN_ESCAPE_PCT) / 100) : carriedValue;
  }
  if (status === RunStatus.Caught) return Math.trunc((carriedValue * CAUGHT_KEEP_PCT) / 100);
  return 0;
}

/** The run's score in thousands of dollars (0 until it ends). */
export function runScore(s: RunState): number {
  return scoreFor(s.player.carriedValue, s.status, s.clean);
}

/** A finished run as it is ranked. */
export type RankedRun = { score: number; ticks: number };

/**
 * Board order: negative if a ranks above b. Higher score first; on equal scores, fewer ticks.
 * Use with Array.prototype.sort.
 */
export function compareRuns(a: RankedRun, b: RankedRun): number {
  if (a.score !== b.score) return b.score - a.score;
  return a.ticks - b.ticks;
}

/** Value of the vault loot still in the vault, in thousands of dollars. */
export function leftInVault(s: RunState): number {
  let total = 0;
  s.building.loot.forEach((l, i) => {
    if (l.inVault && s.lootTaken[i] !== true) total += LOOT_VALUE[l.type];
  });
  return total;
}

/** End the run at the end of this tick and fill the closing splits. No-op once it has ended. */
function finishRun(s: RunState, status: RunStatusCode): boolean {
  if (s.status !== RunStatus.Running) return false;
  s.status = status;
  s.splits.end = s.tick + 1;
  s.splits.leftInVault = leftInVault(s);
  if (status === RunStatus.Caught) s.splits.lossReason = 'caught';
  else s.splits.lossReason = s.clean ? null : 'clean-missed';
  return true;
}

/** End the run as caught, with a caught event saying by whom. */
export function endCaught(s: RunState, by: 'guard' | 'police' | 'time', events: SimEvent[]): void {
  if (finishRun(s, RunStatus.Caught)) events.push({ type: 'caught', by });
}

/** End the run as escaped through exit index `exit`. */
export function endEscaped(s: RunState, exit: number, events: SimEvent[]): void {
  if (finishRun(s, RunStatus.Escaped)) events.push({ type: 'escaped', exit });
}
