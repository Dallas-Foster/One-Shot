// Debrief (stub): per phase your time, with columns for the player above you and #1 that fill in
// once the boards are live (T17); money left in the vault; the free tip first. Relevant cosmetics
// come with the shop (T19) and are never power items.
import { CAUGHT_KEEP_PCT, CLEAN_ESCAPE_PCT } from '@one-job/sim';
import { PHASES, type RunResult } from '../../game/result';
import { formatClock, formatMoney } from '../format';
import { button, chrome, h, mount, rowEl } from './dom';
import { PHASE_LABELS } from './results';

export type DebriefPhase = { label: string; you: string; above: string; top: string };
export type DebriefModel = { phases: DebriefPhase[]; left: string; tip: string };

/** One free tip, picked from the biggest thing that cost this run money or time. */
export function debriefTip(r: RunResult): string {
  if (!r.vaultOpened) return 'Practise the dial in dry runs: tap as each number comes round.';
  if (!r.escaped) {
    return `Caught means keeping ${CAUGHT_KEEP_PCT}%. Learn the guard routes and sneak through their beats.`;
  }
  if (!r.clean) {
    return `Stay unseen for the Clean bonus: +${CLEAN_ESCAPE_PCT - 100}% on everything you carry out.`;
  }
  if (r.leftInVault > 0) {
    return `You left ${formatMoney(r.leftInVault)} in the vault. Each bag slows you: plan the way out.`;
  }
  return 'A clean sweep. Now shave seconds: ties on the board go to the faster crew.';
}

export function debriefModel(r: RunResult): DebriefModel {
  return {
    phases: PHASES.map((p) => {
      const t = r.phases[p];
      return {
        label: PHASE_LABELS[p],
        you: t === null ? '—' : formatClock(t),
        above: '—',
        top: '—',
      };
    }),
    left: formatMoney(r.leftInVault),
    tip: debriefTip(r),
  };
}

export type DebriefActions = { back(): void; continue(): void };

export function renderDebrief(root: HTMLElement, m: DebriefModel, on: DebriefActions): void {
  mount(
    root,
    'debrief',
    chrome('h2', 'Debrief'),
    h(
      'ul',
      'splits debrief-table',
      rowEl('row head', 'Phase', 'You', 'Above you', '#1'),
      ...m.phases.map((p) => rowEl('row', p.label, p.you, p.above, p.top)),
    ),
    h('p', 'board-foot', 'Times for the crew above you and #1 appear once the boards are live.'),
    h('p', 'detail', `Left in the vault: ${m.left}`),
    h('p', 'tip', h('b', '', 'Tip: '), m.tip),
    h(
      'nav',
      'menu menu-row',
      button('Week', on.continue, { primary: true }),
      button('Back', on.back),
    ),
  );
}
