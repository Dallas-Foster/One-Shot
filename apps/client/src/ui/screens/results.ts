// Results after a practice run (dry run or rookie job): big dollar figure, escaped / caught, Clean
// badge, practice best and practice rank, split times. Ranked results: ranked-results.ts.
import { CAUGHT_KEEP_PCT, CLEAN_ESCAPE_PCT, RunStatus, TICK_HZ } from '@one-job/sim';
import { PHASES, type PhaseName, type RunResult } from '../../game/result';
import { formatClock, formatMoney, formatScore, scoreBreakdown } from '../format';
import { button, chrome, h, mount, rowEl } from './dom';

export const PHASE_LABELS: Record<PhaseName, string> = {
  infiltrate: 'Infiltrate',
  crack: 'Crack',
  loot: 'Loot',
  getaway: 'Getaway',
};

export type Split = { label: string; time: string };

export type ResultsModel = {
  eyebrow: string;
  heading: string;
  money: string;
  /** How the score was made: money kept × the share kept for time. */
  breakdown: string;
  clean: boolean;
  detail: string;
  best: string;
  /** Practice board line once POST /runs/dry answers ('' when not submitted). */
  rank: string;
  splits: Split[];
  rookie: boolean;
};

/**
 * Phase times, then the total. Each phase is the gap between its start and end rounded up to the
 * second, so the lines always add up to the total (rounding each phase alone would not).
 */
export function splitLines(r: RunResult): Split[] {
  const secs = (ticks: number): number => Math.ceil(ticks / TICK_HZ);
  let at = 0;
  const lines = PHASES.map((p) => {
    const t = r.phases[p];
    if (t === null) return { label: PHASE_LABELS[p], time: '—' };
    const from = secs(at);
    at += t;
    return { label: PHASE_LABELS[p], time: formatClock((secs(at) - from) * TICK_HZ) };
  });
  return [...lines, { label: 'Total', time: formatClock(r.ticks) }];
}

function detailOf(r: RunResult): string {
  const bags = r.bags === 1 ? '1 bag' : `${r.bags} bags`;
  if (!r.escaped) return `Caught with ${formatMoney(r.carried)}: you keep ${CAUGHT_KEEP_PCT}%`;
  if (r.carried === 0) return 'Out clean, but with empty hands';
  if (r.clean) return `${bags} out, never spotted: +${CLEAN_ESCAPE_PCT - 100}% Clean bonus`;
  return `${bags} out · spotted, so no Clean bonus`;
}

/** The score's working, from the result. */
export function breakdownOf(r: RunResult): string {
  const status = r.escaped ? RunStatus.Escaped : RunStatus.Caught;
  return scoreBreakdown(r.carried, status, r.clean, r.ticks);
}

/**
 * prevBest is the practice best before this run (null if this was the first); rank is the line
 * about the practice board, once the server has answered.
 */
export function resultsModel(r: RunResult, prevBest: number | null, rank = ''): ResultsModel {
  const rookie = r.mode === 'rookie';
  let best: string;
  if (rookie) best = 'Instant practice score';
  else if (prevBest === null) best = 'Your first practice score this week';
  else if (r.score > prevBest) best = `New practice best! (was ${formatScore(prevBest)})`;
  else best = `Practice best: ${formatScore(prevBest)}`;
  return {
    eyebrow: rookie ? 'Rookie job · practice' : `Dry run · ${r.buildingName}`,
    heading: r.escaped ? 'Escaped' : 'Caught',
    money: formatScore(r.score),
    breakdown: breakdownOf(r),
    clean: r.escaped && r.clean && r.carried > 0,
    detail: detailOf(r),
    best,
    rank,
    splits: splitLines(r),
    rookie,
  };
}

export type ResultsActions = { retry(): void; debrief(): void; continue(): void };

export function renderResults(root: HTMLElement, m: ResultsModel, on: ResultsActions): void {
  const buttons = m.rookie
    ? [button('Continue', on.continue, { primary: true }), button('Try again', on.retry)]
    : [
        button('Run again', on.retry, { primary: true }),
        button('Debrief', on.debrief),
        button('Week', on.continue),
      ];
  mount(
    root,
    'results',
    h('p', 'eyebrow', m.eyebrow),
    chrome('h2', m.heading, m.heading === 'Caught' ? 'caught' : 'escaped'),
    h('p', 'huge-money', m.money),
    m.breakdown === '' ? null : h('p', 'detail', m.breakdown),
    m.clean ? h('p', 'badge-clean', 'CLEAN') : null,
    h('p', 'detail', m.detail),
    h('p', 'best', m.best),
    m.rank === '' ? null : h('p', 'form-status', m.rank),
    h('ul', 'splits', ...m.splits.map((s) => rowEl('row', s.label, s.time))),
    h('nav', 'menu menu-row', ...buttons),
  );
}
