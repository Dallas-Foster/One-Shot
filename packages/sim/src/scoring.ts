// Run end, score and splits (docs/spec-sim.md, Escape, Caught, Score and Splits).
// - Money kept: escape banks everything carried, × CLEAN_ESCAPE_PCT / 100 if the run stayed clean;
//   caught (by a guard, by police or by the tick cap) keeps CAUGHT_KEEP_PCT of the carried value.
// - Score, in points: 1 point per dollar kept, × a speed multiplier when the crew escapes: ×(1 +
//   SPEED_BONUS_MAX_PCT% × ticks left ÷ MAX_TICKS), so ×2.00 at once, ×1.70 at 3:00, ×1.50 at 5:00
//   and ×1.00 at the tick cap. A caught run scores its 25% at ×1.00. Every tick saved counts.
// - Money is in thousands of dollars (MONEY_UNIT_DOLLARS); divisions truncate. Equal scores rank
//   the run with fewer ticks first.
// - Splits: vaultReached and vaultOpen are set by vault.ts, lastLoot by interact.ts; ending a run
//   sets end, leftInVault and lossReason ('caught', 'clean-missed' for a non-clean escape, else null).
import {
  CAUGHT_KEEP_PCT,
  CLEAN_ESCAPE_PCT,
  LOOT_VALUE,
  MAX_TICKS,
  MONEY_UNIT_DOLLARS,
  SPEED_BONUS_MAX_PCT,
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

/** Ticks left of MAX_TICKS after a run of `ticks` (0 at or past the cap). */
export function timeLeft(ticks: number): number {
  return Math.max(0, MAX_TICKS - ticks);
}

/**
 * The speed multiplier in hundredths of a percent (10000 = ×1.00): ×2.00 for an instant escape
 * down to ×1.00 at the tick cap; ×1.00 for any run that did not escape.
 */
export function speedMultiplier(status: RunStatusCode, ticks: number): number {
  if (status !== RunStatus.Escaped) return 10000;
  return 10000 + Math.trunc((SPEED_BONUS_MAX_PCT * 100 * timeLeft(ticks)) / MAX_TICKS);
}

/** Score in points: dollars kept × the speed multiplier (exact, then truncated). 0 while running. */
export function scoreFor(
  carriedValue: number,
  status: RunStatusCode,
  clean: boolean,
  ticks: number,
): number {
  const kept = moneyKept(carriedValue, status, clean);
  if (status !== RunStatus.Escaped) return kept;
  return kept + Math.trunc((kept * SPEED_BONUS_MAX_PCT * timeLeft(ticks)) / (100 * MAX_TICKS));
}

/** The run's score in points (0 until it ends). */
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
