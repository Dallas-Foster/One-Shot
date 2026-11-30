// A finished practice run as the results and debrief screens show it. Everything comes from the
// sim's final state (status, score, splits); the client only formats it.
import { RunStatus, runScore, type Splits } from '@one-job/sim';
import type { DryRun, PracticeMode } from './dry-run';

export type PhaseName = 'infiltrate' | 'crack' | 'loot' | 'getaway';
export const PHASES: readonly PhaseName[] = ['infiltrate', 'crack', 'loot', 'getaway'];

/** Ticks spent in each phase; null when the run never got there. */
export type PhaseTicks = Record<PhaseName, number | null>;

export type RunResult = {
  mode: PracticeMode;
  buildingId: string;
  buildingName: string;
  entry: number;
  escaped: boolean;
  clean: boolean;
  score: number; // thousands of dollars, after the Caught cut or the Clean bonus
  carried: number; // thousands of dollars carried at the end
  bags: number;
  ticks: number;
  phases: PhaseTicks;
  leftInVault: number; // thousands of dollars
  vaultOpened: boolean;
};

/**
 * Phase lengths from the split ticks: infiltrate = start → vault reached, crack = → vault open,
 * loot = → last pickup (or vault open if nothing was taken after it), getaway = → end.
 */
export function phaseTicks(s: Splits): PhaseTicks {
  const end = s.end;
  const span = (from: number | null, to: number | null): number | null =>
    from === null || to === null ? null : Math.max(0, to - from);
  const lootEnd =
    s.lastLoot !== null && s.vaultOpen !== null && s.lastLoot > s.vaultOpen
      ? s.lastLoot
      : s.vaultOpen;
  return {
    infiltrate: span(0, s.vaultReached),
    crack: span(s.vaultReached, s.vaultOpen),
    loot: span(s.vaultOpen, s.vaultOpen === null ? null : lootEnd),
    getaway: span(lootEnd, end),
  };
}

/** The result of a run that has ended, or null while it is still going. */
export function resultOf(r: DryRun): RunResult | null {
  const s = r.state;
  if (s.status === RunStatus.Running) return null;
  return {
    mode: r.opts.mode === 'rookie' ? 'rookie' : 'dry',
    buildingId: s.building.id,
    buildingName: s.building.name,
    entry: r.opts.entry,
    escaped: s.status === RunStatus.Escaped,
    clean: s.clean,
    score: runScore(s),
    carried: s.player.carriedValue,
    bags: s.player.carried.length,
    ticks: s.tick,
    phases: phaseTicks(s.splits),
    leftInVault: s.splits.leftInVault,
    vaultOpened: s.vault.open,
  };
}
