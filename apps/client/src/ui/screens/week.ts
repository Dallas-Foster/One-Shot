// Week screen: building name and art, the job (every floor and getaway, all open from Monday),
// your practice best, the
// friends practice board, the global board (top 100, scrolling, + you), "Dry run" always, and "Take your shot"
// Fri–Sun only, or "Shot taken: $X, rank #Y" once it is spent.
import type { BoardEntry, BoardResponse, ResultsResponse } from '@one-job/shared';
import type { Building } from '@one-job/sim';
import {
  DAY_MS,
  RANKED_FROM_DAY,
  formatCountdown,
  rankedOpen,
  weekDay,
  weekStart,
} from '../../app/calendar';
import type { WeekInfo } from '../../app/week-data';
import { formatScore } from '../format';
import { floorName } from '../hud-model';
import { button, chrome, h, mount, rowEl } from './dom';
import { lootBonusLabel, type LootBonus } from './shop';

/** One line of "The job": a floor, or the getaway routes. */
export type JobLine = { label: string; detail: string };
export type BoardLine = { rank: string; name: string; score: string; you: boolean };

export type RankedLine = {
  /** The button to offer: take the shot, resume a running one, or none. */
  action: 'take' | 'resume' | null;
  note: string;
  /** "Shot taken: $X, rank #Y" once the shot is spent. */
  taken: string | null;
  debrief: boolean;
};

export type WeekModel = {
  name: string;
  week: string;
  /** Every floor and the getaways: the whole building is open for dry runs all week. */
  job: JobLine[];
  best: string;
  hasBest: boolean;
  friends: BoardLine[];
  friendsFoot: string | null;
  global: BoardLine[];
  you: string; // your line under the global board
  ranked: RankedLine;
};

export type WeekView = {
  info: WeekInfo;
  global: BoardResponse | null;
  friends: BoardResponse | null;
  shot: ResultsResponse | null;
  signedIn: boolean;
};

const line = (e: BoardEntry): BoardLine => ({
  rank: `#${e.rank}`,
  name: e.me ? 'You' : e.displayName,
  score: formatScore(e.score),
  you: e.me,
});

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** What the shot area says: the window, the button, or the shot already taken. */
export function rankedLine(v: WeekView, now: number): RankedLine {
  const none = { taken: null, debrief: false };
  if (!v.info.online) return { action: null, note: v.info.note ?? 'Offline', ...none };
  if (v.info.preview === true) return { action: null, note: 'Preview: dry runs only', ...none };
  const shot = v.shot;
  if (shot !== null) {
    const provisional = shot.final ? '' : ' (provisional)';
    switch (shot.status) {
      case 'started':
        return { action: 'resume', note: 'Your shot is still on', ...none };
      case 'finished': {
        const rank = shot.provisionalRank === null ? '' : `, rank #${shot.provisionalRank}`;
        const money = formatScore(shot.claimedScore ?? 0);
        return {
          action: null,
          note: 'Checking your run',
          taken: `Shot taken: ${money}${rank}${provisional}`,
          debrief: true,
        };
      }
      case 'validated': {
        const r = shot.result;
        const text =
          r === null ? 'Shot taken' : `Shot taken: ${formatScore(r.score)}, rank #${r.rank}`;
        return {
          action: null,
          note: shot.final ? 'Final result' : 'Results final on Monday',
          taken: `${text}${provisional}`,
          debrief: true,
        };
      }
      case 'rejected':
        return {
          action: null,
          note: 'Your run did not pass the server check',
          taken: 'Shot taken: not counted',
          debrief: false,
        };
      case 'voided':
        return { action: null, note: 'Your shot was voided', taken: 'Shot voided', debrief: false };
    }
  }
  if (!rankedOpen(now)) {
    const opensIn = weekStart(now) + RANKED_FROM_DAY * DAY_MS - now;
    const note =
      opensIn > 0 ? `Ranked window opens in ${formatCountdown(opensIn)}` : 'Ranked window closed';
    return { action: null, note, ...none };
  }
  return {
    action: 'take',
    note: v.signedIn ? 'One shot. No retries.' : 'Sign in to take it',
    ...none,
  };
}

function friendsFoot(v: WeekView): string | null {
  if (v.friends === null) return v.info.online ? 'Board unavailable' : null;
  if (!v.signedIn) return 'Sign in to add friends by code';
  return v.friends.top.some((e) => !e.me) ? null : 'Add friends by code in Profile';
}

function youLine(v: WeekView): string {
  const me = v.global?.me;
  if (me !== undefined && me !== null) return `You: #${me.rank} · ${formatScore(me.score)}`;
  if (v.shot?.status === 'finished') return 'You: checking your run';
  return 'You: no shot taken yet';
}

const EXIT_NAMES: Readonly<Record<string, string>> = {
  van: 'Van',
  heli: 'Helicopter',
  boat: 'Boat',
};

/** "The job": each floor with what is on it, then the getaway vehicles. */
export function jobLines(b: Building): JobLine[] {
  const floors = b.floors.map((_, i) => {
    const what: string[] = [];
    const entries = b.entries.filter((e) => e.floor === i).length;
    if (entries > 0) what.push(entries === 1 ? '1 way in' : `${entries} ways in`);
    if (b.vault.floor === i) what.push('vault');
    const guards = b.guards.filter((g) => g.floor === i).length;
    if (guards > 0) what.push(guards === 1 ? '1 guard' : `${guards} guards`);
    const cams = b.cameras.filter((c) => c.floor === i).length;
    if (cams > 0) what.push(cams === 1 ? '1 camera' : `${cams} cameras`);
    return { label: floorName(b, i), detail: what.join(' · ') };
  });
  const exits = [...new Set(b.exits.map((e) => EXIT_NAMES[e.type] ?? e.type))];
  return exits.length === 0 ? floors : [...floors, { label: 'Getaway', detail: exits.join(' · ') }];
}

export function weekModel(b: Building, v: WeekView, now: number, best: number | null): WeekModel {
  const number = v.info.number === null ? 'Practice' : `Week ${v.info.number}`;
  const week = v.info.preview === true ? `${number} · Preview` : number;
  return {
    name: b.name,
    week: `${week} · ${DAYS[weekDay(now)] ?? ''}`,
    job: jobLines(b),
    best: best === null ? 'No dry runs yet' : formatScore(best),
    hasBest: best !== null,
    friends: (v.friends?.top ?? []).map(line),
    friendsFoot: friendsFoot(v),
    global: (v.global?.top ?? []).slice(0, GLOBAL_TOP).map(line),
    you: v.info.online ? youLine(v) : '',
    ranked: rankedLine(v, now),
  };
}

export type WeekActions = {
  dryRun(): void;
  takeShot(): void;
  resumeShot(): void;
  debrief(): void;
  rookie(): void;
  shop(): void;
  profile(): void;
  back(): void;
  /** The +100 Loot rewarded ad (shown only when the ad director offers it). */
  lootBonus(): void;
};

/** How many runs the global board lists (the server sends this many, packages TOP_N). */
export const GLOBAL_TOP = 100;

function board(
  title: string,
  rows: BoardLine[],
  empty: string,
  foot: string | null,
  scroll = false,
): HTMLElement {
  return h(
    'div',
    scroll ? 'board board-scroll' : 'board',
    h('h3', '', title),
    rows.length === 0
      ? h('p', 'board-empty', empty)
      : h('ol', '', ...rows.map((r) => rowEl(r.you ? 'row you' : 'row', r.rank, r.name, r.score))),
    foot === null || foot === '' ? null : h('p', 'board-foot', foot),
  );
}

function shotArea(m: WeekModel, on: WeekActions): (HTMLElement | null)[] {
  const r = m.ranked;
  if (r.action === 'take') return [button('Take your shot', on.takeShot, { note: r.note })];
  if (r.action === 'resume') {
    return [button('Resume your shot', on.resumeShot, { primary: true, note: r.note })];
  }
  return [
    r.taken === null ? null : h('p', 'shot-taken', r.taken),
    h('p', 'ranked-note', r.note),
    r.debrief ? button('Debrief', on.debrief) : null,
  ];
}

export function renderWeek(
  root: HTMLElement,
  m: WeekModel,
  on: WeekActions,
  lootBonus: LootBonus = 'none',
): void {
  const bonus =
    lootBonus === 'none'
      ? null
      : button(lootBonusLabel(lootBonus), on.lootBonus, {
          disabled: lootBonus !== 'offer',
          ...(lootBonus === 'offer' ? { note: 'watch an ad' } : {}),
        });
  mount(
    root,
    'week',
    h(
      'header',
      'week-head',
      h('div', 'building-art', h('span', '', m.name.slice(0, 1))),
      h('div', '', h('p', 'eyebrow', m.week), chrome('h2', m.name)),
    ),
    h(
      'div',
      'week-grid',
      h(
        'div',
        'week-col',
        h('h3', '', 'The job'),
        h('ul', 'floors', ...m.job.map((j) => rowEl('row open', j.label, j.detail))),
        h('h3', '', 'Your practice best'),
        h('p', m.hasBest ? 'big-money' : 'big-money none', m.best),
        h(
          'nav',
          'menu',
          button('Dry run', on.dryRun, { primary: m.ranked.action !== 'resume' }),
          ...shotArea(m, on),
          button('Rookie job', on.rookie),
          button('Shop', on.shop),
          bonus,
          button('Profile', on.profile),
          button('Back', on.back),
        ),
      ),
      board('Friends · practice', m.friends, 'No practice scores yet', m.friendsFoot),
      board(`Global · top ${GLOBAL_TOP}`, m.global, 'No validated shots yet', m.you, true),
    ),
  );
}
