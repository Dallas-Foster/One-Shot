// Mocked week data for the week and title screens until the client calls GET /week/current and
// the boards (T17). The calendar maths comes from packages/shared/src/week.ts, the same code
// the server uses, so floor countdowns and the ranked window behave.
// Dev URL option ?day=0–6 pins the weekday (0 = Mon) to preview unlocks and the ranked window.
import {
  DAY_MS,
  RANKED_OPENS_DAY,
  floorOpensAt,
  rankedWindowOpen,
  unlockedFloorCount as openFloors,
  weekDay,
  weekStart,
} from '@one-job/shared/week';
import { DEFAULT_BUILDING } from '../game/buildings';

export { DAY_MS, weekDay, weekStart };
const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;
/** Ranked window opens Friday 00:00 UTC (day 4) and closes Sunday 23:59:59. */
export const RANKED_FROM_DAY = RANKED_OPENS_DAY;

export type BoardRow = { rank: number; name: string; score: number; you: boolean };

export type WeekData = {
  number: number; // the ONE JOB week number shown on share cards
  buildingId: string;
  crews: number; // crews that have gone in this week
  topTake: number; // this week's #1, thousands of dollars
  friends: BoardRow[]; // practice board
  global: BoardRow[]; // top 10
};

/** The same time of day moved to weekday `day` of t's week (for ?day=). */
export function atWeekDay(t: number, day: number): number {
  return t + (day - weekDay(t)) * DAY_MS;
}

export type FloorUnlock = { floor: number; open: boolean; opensInMs: number };

export function floorUnlocks(unlockDay: readonly number[], t: number): FloorUnlock[] {
  return floorOpensAt(unlockDay, weekStart(t)).map((at, floor) => {
    const opensInMs = Math.max(0, at - t);
    return { floor, open: opensInMs === 0, opensInMs };
  });
}

/** Floors a dry run may use: open floors counted from the ground up, never fewer than one. */
export function unlockedFloorCount(unlockDay: readonly number[], t: number): number {
  return Math.max(1, openFloors(unlockDay, weekStart(t), t));
}

export function rankedOpen(t: number): boolean {
  return rankedWindowOpen(weekStart(t), t);
}

/** 1d 4h · 3h 12m · 12m · <1m */
export function formatCountdown(ms: number): string {
  if (ms >= DAY_MS) return `${Math.floor(ms / DAY_MS)}d ${Math.floor((ms % DAY_MS) / HOUR_MS)}h`;
  if (ms >= HOUR_MS) return `${Math.floor(ms / HOUR_MS)}h ${Math.floor((ms % HOUR_MS) / MIN_MS)}m`;
  if (ms >= MIN_MS) return `${Math.floor(ms / MIN_MS)}m`;
  return '<1m';
}

const row = (rank: number, name: string, score: number): BoardRow => ({
  rank,
  name,
  score,
  you: false,
});

/** This week's mocked numbers. */
export function mockWeek(): WeekData {
  return {
    number: 1,
    buildingId: DEFAULT_BUILDING,
    crews: 18_402,
    topTake: 6_020,
    friends: [
      row(1, 'quietcarl', 3_480),
      row(2, 'mopbucket', 2_210),
      row(3, 'linz_on_the_roof', 940),
    ],
    global: [
      row(1, 'velvet_gloves', 6_020),
      row(2, 'NOPE_NOT_ME', 5_870),
      row(3, 'grandma_heist', 5_640),
      row(4, 'tin_whistle', 5_410),
      row(5, 'k9_bait', 5_120),
      row(6, 'slowhands', 4_980),
      row(7, 'the_accountant', 4_760),
      row(8, 'ducttape_dan', 4_515),
      row(9, 'paperclip', 4_330),
      row(10, 'midnight_oil', 4_180),
    ],
  };
}

/** The friends practice board with your practice best slotted in by score. */
export function withYou(rows: readonly BoardRow[], best: number | null): BoardRow[] {
  const others = rows.filter((r) => !r.you);
  if (best === null) return others.map((r, i) => ({ ...r, rank: i + 1 }));
  const all = [...others, { rank: 0, name: 'You', score: best, you: true }];
  all.sort((a, b) => b.score - a.score || (a.you ? -1 : b.you ? 1 : 0));
  return all.map((r, i) => ({ ...r, rank: i + 1 }));
}
