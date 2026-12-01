// Debrief: per phase your time vs the player above you vs #1 (ranked, from GET /results), money
// left in the vault, and the free tip first. Practice debriefs show your times only. Relevant
// cosmetics come with the shop (T19) and are never power items.
import { phaseTicks, type ResultsResponse, type Rival } from '@one-job/shared';
import { CAUGHT_KEEP_PCT, CLEAN_ESCAPE_PCT } from '@one-job/sim';
import { PHASES, type PhaseTicks, type RunResult } from '../../game/result';
import { formatClock, formatMoney } from '../format';
import { button, chrome, h, mount, rowEl } from './dom';
import { PHASE_LABELS } from './results';

export type DebriefPhase = { label: string; you: string; above: string; top: string };
export type DebriefModel = {
  phases: DebriefPhase[];
  left: string;
  tip: string;
  foot: string;
  /** Column headers for the rivals (they name the crew when known). */
  aboveLabel: string;
  topLabel: string;
};

type TipFacts = Pick<RunResult, 'vaultOpened' | 'escaped' | 'clean' | 'leftInVault'>;

/** One free tip, picked from the biggest thing that cost this run money or time. */
export function debriefTip(r: TipFacts): string {
  if (!r.vaultOpened)
    return 'Practice the vault lock in dry runs: stop each ring on its green arc.';
  if (!r.escaped) {
    return `Caught means keeping ${CAUGHT_KEEP_PCT}%. Learn the guard routes and sneak through their beats.`;
  }
  if (!r.clean) {
    return `Stay unseen for the Clean bonus: +${CLEAN_ESCAPE_PCT - 100}% on everything you carry out.`;
  }
  if (r.leftInVault > 0) {
    return `You left ${formatMoney(r.leftInVault)} in the vault. Each bag slows you: plan the way out.`;
  }
  return 'A clean sweep. Now shave seconds: ties on the board go to the faster thief.';
}

const clock = (t: number | null | undefined): string =>
  t === null || t === undefined ? '—' : formatClock(t);

function table(you: PhaseTicks, above: PhaseTicks | null, top: PhaseTicks | null): DebriefPhase[] {
  return PHASES.map((p) => ({
    label: PHASE_LABELS[p],
    you: clock(you[p]),
    above: clock(above?.[p]),
    top: clock(top?.[p]),
  }));
}

/** After a dry run: your times; rivals' splits exist only for ranked shots. */
export function debriefModel(r: RunResult): DebriefModel {
  return {
    phases: table(r.phases, null, null),
    left: formatMoney(r.leftInVault),
    tip: debriefTip(r),
    foot: 'Practice run: compare with the thief above you and #1 after your ranked shot.',
    aboveLabel: 'Above you',
    topLabel: '#1',
  };
}

const EMPTY = { vaultReached: null, vaultOpen: null, lastLoot: null, end: null };

const rivalPhases = (r: Rival | null): PhaseTicks | null =>
  r === null ? null : phaseTicks(r.splits);

function pendingFoot(res: ResultsResponse): string {
  switch (res.status) {
    case 'started':
      return 'Your shot is still running.';
    case 'finished':
      return 'Checking your run. The thief above you and #1 appear once it is verified.';
    case 'rejected':
      return 'Your run did not pass the server check, so it is not on the board.';
    case 'voided':
      return 'Your shot was voided.';
    case 'validated':
      return '';
  }
}

/** A ranked debrief from GET /results/:weekId/me; `local` fills in while validation runs. */
export function rankedDebriefModel(res: ResultsResponse, local: RunResult | null): DebriefModel {
  const r = res.result;
  if (r === null) {
    const base = local === null ? null : debriefModel(local);
    return {
      phases: base?.phases ?? table(phaseTicks(EMPTY), null, null),
      left: base?.left ?? '—',
      tip:
        base?.tip ??
        debriefTip({ vaultOpened: false, escaped: false, clean: false, leftInVault: 0 }),
      foot: pendingFoot(res),
      aboveLabel: 'Above you',
      topLabel: '#1',
    };
  }
  const facts = {
    vaultOpened: r.splits.vaultOpen !== null,
    escaped: !r.caught,
    clean: r.clean,
    leftInVault: r.splits.leftInVault,
  };
  const status = res.final ? 'final' : 'so far';
  return {
    phases: table(phaseTicks(r.splits), rivalPhases(res.above), rivalPhases(res.top)),
    left: formatMoney(r.splits.leftInVault),
    tip: debriefTip(facts),
    foot:
      r.rank === 1
        ? `You are #1 of ${r.of.toLocaleString('en-US')} (${status}).`
        : `You are #${r.rank} of ${r.of.toLocaleString('en-US')} (${status}).`,
    aboveLabel: res.above === null ? 'Above you' : `#${res.above.rank} ${res.above.displayName}`,
    topLabel: res.top === null ? '#1' : `#1 ${res.top.displayName}`,
  };
}

export type DebriefActions = { back(): void; continue(): void; share?: () => void };

export function renderDebrief(root: HTMLElement, m: DebriefModel, on: DebriefActions): void {
  mount(
    root,
    'debrief',
    chrome('h2', 'Debrief'),
    h(
      'ul',
      'splits debrief-table',
      rowEl('row head', 'Phase', 'You', m.aboveLabel, m.topLabel),
      ...m.phases.map((p) => rowEl('row', p.label, p.you, p.above, p.top)),
    ),
    m.foot === '' ? null : h('p', 'board-foot', m.foot),
    h('p', 'detail', `Left in the vault: ${m.left}`),
    h('p', 'tip', h('b', '', 'Tip: '), m.tip),
    h(
      'nav',
      'menu menu-row',
      button('Week', on.continue, { primary: true }),
      on.share === undefined ? null : button('Copy share card', on.share),
      button('Back', on.back),
    ),
  );
}
