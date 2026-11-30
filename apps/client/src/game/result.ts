// A finished run as the results and debrief screens show it. Everything comes from the
// sim's final state (status, score, splits); the client only formats it.
import { phaseTicks, type PhaseTicks } from '@one-job/shared';
import { RunStatus, runScore, type RunMode } from '@one-job/sim';
import type { DryRun } from './dry-run';

export { PHASES, phaseTicks, type PhaseName, type PhaseTicks } from '@one-job/shared';

export type RunResult = {
  mode: RunMode;
  buildingId: string;
  buildingName: string;
  entry: number;
  escaped: boolean;
  clean: boolean;
  score: number; // whole dollars: money kept (Caught cut or Clean bonus) × the share kept for time
  carried: number; // thousands of dollars carried at the end
  bags: number;
  ticks: number;
  phases: PhaseTicks;
  leftInVault: number; // thousands of dollars
  vaultOpened: boolean;
};

/** The result of a run that has ended, or null while it is still going. */
export function resultOf(r: DryRun): RunResult | null {
  const s = r.state;
  if (s.status === RunStatus.Running) return null;
  return {
    mode: r.opts.mode,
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
