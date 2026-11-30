// Week calendar for the screens: floor countdowns, the ranked window, countdown text. The maths
// comes from packages/shared/src/week.ts, the same code the server uses. Times are server time
// when online (week-data.ts corrects for clock skew).
// Dev URL option ?day=0–6 pins the weekday (0 = Mon) when playing offline.
import {
  DAY_MS,
  RANKED_OPENS_DAY,
  floorOpensAt,
  rankedWindowOpen,
  unlockedFloorCount as openFloors,
  weekDay,
  weekStart,
} from '@one-job/shared/week';

export { DAY_MS, weekDay, weekStart };
const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;
/** Ranked window opens Friday 00:00 UTC (day 4) and closes Sunday 23:59:59. */
export const RANKED_FROM_DAY = RANKED_OPENS_DAY;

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
