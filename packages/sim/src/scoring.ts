// Run end, score and splits (docs/spec-sim.md, Escape, Caught, Score and Splits).
// - Money kept: escape banks everything carried, × CLEAN_ESCAPE_PCT / 100 if the run stayed clean;
//   caught (by a guard, by police or by the tick cap) keeps CAUGHT_KEEP_PCT of the carried value.
// - Score = money kept in dollars × (MAX_TICKS − ticks) / MAX_TICKS, so every tick saved counts:
//   a 3:00 run keeps 70%, a 5:00 run 50%, and the tick cap scores 0.
// - Money is in thousands of dollars (MONEY_UNIT_DOLLARS), the score in whole dollars; divisions
//   truncate. Equal scores rank the run with fewer ticks first.
// - Splits: vaultReached and vaultOpen are set by vault.ts, lastLoot by interact.ts; ending a run
//   sets end, leftInVault and lossReason ('caught', 'clean-missed' for a non-clean escape, else null).
import {
  CAUGHT_KEEP_PCT,
  CLEAN_ESCAPE_PCT,
  LOOT_VALUE,
  MAX_TICKS,
  MONEY_UNIT_DOLLARS,
} from './constants';
import { RunStatus, type RunState, type RunStatusCode, type SimEvent } from './types';

/** Dollars kept for a carried value (thousands) and how the run ended. A run still going keeps 0. */
export function moneyKept(carriedValue: number, status: RunStatusCode, clean: boolean): number {
  const dollars = carriedValue * MONEY_UNIT_DOLLARS;
  if (status === RunStatus.Escaped) {
    return clean ? Math.trunc((dollars * CLEAN_ESCAPE_PCT) / 100) : dollars;
  }
  if (status === RunStatus.Caught) return Math.trunc((dollars * CAUGHT_KEEP_PCT) / 100);
  return 0;
}

/** Share of the money a run of `ticks` keeps, in parts per MAX_TICKS (ticks left). */
export function timeLeft(ticks: number): number {
  return Math.max(0, MAX_TICKS - ticks);
}

/** Score in dollars: money kept × ticks left ÷ MAX_TICKS. A run still going scores 0. */
export function scoreFor(
  carriedValue: number,
  status: RunStatusCode,
  clean: boolean,
  ticks: number,
): number {
  return Math.trunc((moneyKept(carriedValue, status, clean) * timeLeft(ticks)) / MAX_TICKS);
}

/** The run's score in dollars (0 until it ends). */
export function runScore(s: RunState): number {
  return scoreFor(s.player.carriedValue, s.status, s.clean, s.splits.end ?? s.tick);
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
