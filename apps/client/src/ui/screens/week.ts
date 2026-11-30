// Week screen: building name and art, floors with unlock countdowns, your practice best, the
// friends practice board, the global board (top 10 + you), "Dry run" always, and "Take your shot"
// Fri–Sun only. Week data is mocked until T15/T17.
import type { Building } from '@one-job/sim';
import {
  DAY_MS,
  RANKED_FROM_DAY,
  floorUnlocks,
  formatCountdown,
  rankedOpen,
  unlockedFloorCount,
  weekDay,
  weekStart,
  withYou,
  type WeekData,
} from '../../app/mock-week';
import { formatMoney } from '../format';
import { floorName } from '../hud-model';
import { button, chrome, h, mount, rowEl } from './dom';

export type FloorLine = { label: string; status: string; open: boolean };
export type BoardLine = { rank: string; name: string; score: string; you: boolean };

export type WeekModel = {
  name: string;
  week: string;
  floors: FloorLine[];
  unlockedFloors: number;
  best: string;
  hasBest: boolean;
  friends: BoardLine[];
  global: BoardLine[];
  you: string; // your line under the global board
  ranked: { open: boolean; note: string };
};

const line = (r: { rank: number; name: string; score: number; you: boolean }): BoardLine => ({
  rank: `#${r.rank}`,
  name: r.name,
  score: formatMoney(r.score),
  you: r.you,
});

export function weekModel(b: Building, w: WeekData, now: number, best: number | null): WeekModel {
  const open = rankedOpen(now);
  const rankedIn = weekStart(now) + RANKED_FROM_DAY * DAY_MS - now;
  return {
    name: b.name,
    week: `Week ${w.number} · ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][weekDay(now)] ?? ''}`,
    floors: floorUnlocks(b.unlockDay, now).map((u) => ({
      label: floorName(b, u.floor),
      status: u.open ? 'Open' : `Opens in ${formatCountdown(u.opensInMs)}`,
      open: u.open,
    })),
    unlockedFloors: unlockedFloorCount(b.unlockDay, now),
    best: best === null ? 'No dry runs yet' : formatMoney(best),
    hasBest: best !== null,
    friends: withYou(w.friends, best).map(line),
    global: w.global.slice(0, 10).map(line),
    you: 'You: no shot taken yet',
    ranked: open
      ? { open: true, note: 'Sign-in opens soon' }
      : { open: false, note: `Ranked window opens in ${formatCountdown(rankedIn)}` },
  };
}

export type WeekActions = { dryRun(): void; rookie(): void; profile(): void; back(): void };

function board(title: string, rows: BoardLine[], foot?: string): HTMLElement {
  return h(
    'div',
    'board',
    h('h3', '', title),
    h('ol', '', ...rows.map((r) => rowEl(r.you ? 'row you' : 'row', r.rank, r.name, r.score))),
    foot === undefined ? null : h('p', 'board-foot', foot),
  );
}

export function renderWeek(root: HTMLElement, m: WeekModel, on: WeekActions): void {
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
        h('h3', '', 'Floors'),
        h(
          'ul',
          'floors',
          ...m.floors.map((f) => rowEl(f.open ? 'row open' : 'row locked', f.label, f.status)),
        ),
        h('h3', '', 'Your practice best'),
        h('p', m.hasBest ? 'big-money' : 'big-money none', m.best),
        h(
          'nav',
          'menu',
          button('Dry run', on.dryRun, { primary: true }),
          m.ranked.open
            ? button('Take your shot', () => {}, { disabled: true, note: m.ranked.note })
            : h('p', 'ranked-note', m.ranked.note),
          button('Rookie job', on.rookie),
          button('Profile', on.profile),
          button('Back', on.back),
        ),
      ),
      board('Friends · practice', m.friends),
      board('Global · top 10', m.global, m.you),
    ),
  );
}
