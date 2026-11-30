// Ranked results: big dollar figure, escaped / caught, Clean badge, provisional rank, split times;
// buttons: share, debrief, back (docs/spec-client.md). The score is the client's sim claim until
// the server has re-simulated it. No ads here (CLAUDE.md rule 6).
import type { FinishResponse, ResultsResponse } from '@one-job/shared';
import type { RunResult } from '../../game/result';
import type { Delivery } from '../../game/uploader';
import { formatScore } from '../format';
import { shareCard } from '../share';
import { button, chrome, h, mount, rowEl } from './dom';
import { resultsModel, type Split } from './results';

export type RankedResultsModel = {
  eyebrow: string;
  heading: string;
  money: string;
  breakdown: string;
  clean: boolean;
  detail: string;
  rank: string;
  status: string;
  error: boolean;
  splits: Split[];
  /** The share card text, once the rank is known. */
  share: string | null;
};

function rankLine(sent: FinishResponse, res: ResultsResponse | null): string {
  const crews = Math.max(res?.crews ?? 0, sent.crews).toLocaleString('en-US');
  const v = res?.result;
  if (v !== null && v !== undefined) {
    return `Rank #${v.rank} of ${crews}${res?.final === true ? '' : ' · final on Monday'}`;
  }
  return `Provisional rank #${sent.provisionalRank} of ${crews}`;
}

function statusLine(d: Delivery | null, res: ResultsResponse | null): string {
  if (d === null || d.kind === 'sending') return 'Locking in your score…';
  if (d.kind === 'offline')
    return 'Saved on this device. It is sent as soon as you are back online.';
  if (d.kind === 'failed') {
    return d.error.code === 'run_not_active'
      ? 'This shot can no longer be counted.'
      : 'Could not send your score. It is saved and will be sent next time you play.';
  }
  if (res?.status === 'validated') return 'Verified by the server.';
  if (res?.status === 'rejected') return 'Your run did not pass the server check.';
  return 'Checking your run…';
}

export function rankedResultsModel(
  r: RunResult,
  week: number,
  d: Delivery | null,
  res: ResultsResponse | null,
): RankedResultsModel {
  const base = resultsModel(r, null);
  const sent = d?.kind === 'sent' ? d.response : null;
  const rank =
    res?.result?.rank ?? res?.provisionalRank ?? (sent === null ? null : sent.provisionalRank);
  const share =
    sent === null || res === null || rank === null
      ? null
      : shareCard({
          week,
          score: res.result?.score ?? r.score,
          escaped: r.escaped,
          clean: r.clean,
          phases: r.phases,
          medians: res.medians,
          leftInVault: r.leftInVault,
          rank,
          of: Math.max(res.crews, sent.crews),
        });
  return {
    eyebrow: `Ranked · ${r.buildingName} · Week ${week}`,
    heading: base.heading,
    money: formatScore(res?.result?.score ?? r.score),
    breakdown: base.breakdown,
    clean: base.clean,
    detail: base.detail,
    rank: sent === null ? '' : rankLine(sent, res),
    status: statusLine(d, res),
    error: d?.kind === 'failed' || res?.status === 'rejected',
    splits: base.splits,
    share,
  };
}

export type RankedResultsActions = { share(): void; debrief(): void; continue(): void };

export function renderRankedResults(
  root: HTMLElement,
  m: RankedResultsModel,
  on: RankedResultsActions,
  copied: string | null,
): void {
  mount(
    root,
    'results',
    h('p', 'eyebrow', m.eyebrow),
    chrome('h2', m.heading, m.heading === 'Caught' ? 'caught' : 'escaped'),
    h('p', 'huge-money', m.money),
    m.breakdown === '' ? null : h('p', 'detail', m.breakdown),
    m.clean ? h('p', 'badge-clean', 'CLEAN') : null,
    h('p', 'detail', m.detail),
    m.rank === '' ? null : h('p', 'best', m.rank),
    h('p', m.error ? 'form-status error' : 'form-status', m.status),
    h('ul', 'splits', ...m.splits.map((s) => rowEl('row', s.label, s.time))),
    m.share === null ? null : h('pre', 'share-card', m.share),
    copied === null ? null : h('p', 'form-status', copied),
    h(
      'nav',
      'menu menu-row',
      button('Copy share card', on.share, {
        primary: m.share !== null,
        disabled: m.share === null,
      }),
      button('Debrief', on.debrief),
      button('Week', on.continue),
    ),
  );
}
