// Week calendar maths (docs/brief.md "Week (UTC)", docs/spec-server.md "weeks" table).
// Every time is a UTC epoch in milliseconds. A week starts Monday 00:00 UTC; days count from 0 = Mon.
// The whole building is open from Monday: every floor's unlockDay is 0 (the content validator
// insists) and the getaway routes open on day 0 too. The unlock maths below stays generic.
// The ranked window runs Fri 00:00 until ranked_closes_at, Sun 23:59:59.
// Plain arithmetic only (no Date), so server and client agree to the millisecond.

export const SECOND_MS = 1_000;
export const DAY_MS = 86_400_000;
export const WEEK_MS = 7 * DAY_MS;

/** Exits (getaway routes) open with the week, Monday. Must equal EXITS_UNLOCK_DAY in packages/sim. */
export const GETAWAY_DAY = 0;
/** The ranked window opens Friday 00:00. */
export const RANKED_OPENS_DAY = 4;

/** 1970-01-05 00:00 UTC, the first Monday after the epoch. */
const FIRST_MONDAY_MS = 4 * DAY_MS;

/** Monday 00:00 UTC of the week containing t. */
export function weekStart(t: number): number {
  const since = t - FIRST_MONDAY_MS;
  const into = ((since % WEEK_MS) + WEEK_MS) % WEEK_MS;
  return t - into;
}

/** 0 = Monday … 6 = Sunday, in UTC. */
export function weekDay(t: number): number {
  return Math.floor((t - weekStart(t)) / DAY_MS);
}

/** True when t is exactly a Monday 00:00 UTC. */
export function isWeekStart(t: number): boolean {
  return Number.isInteger(t) && weekStart(t) === t;
}

export interface WeekTimes {
  /** Monday 00:00: the week opens and floor 0 usually unlocks. */
  startsAt: number;
  /** Friday 00:00. */
  rankedOpensAt: number;
  /** Sunday 23:59:59; the window is closed from this instant. */
  rankedClosesAt: number;
  /** The next Monday 00:00, when the following week starts. */
  endsAt: number;
}

/** The fixed times of the week starting at startsAt (a Monday 00:00 UTC). */
export function weekTimes(startsAt: number): WeekTimes {
  if (!isWeekStart(startsAt)) {
    throw new RangeError(`week must start on a Monday 00:00 UTC, got ${startsAt}`);
  }
  const endsAt = startsAt + WEEK_MS;
  return {
    startsAt,
    rankedOpensAt: startsAt + RANKED_OPENS_DAY * DAY_MS,
    rankedClosesAt: endsAt - SECOND_MS,
    endsAt,
  };
}

/** When day `day` (0 = Mon) of the week starting at startsAt begins. */
export function dayOpensAt(startsAt: number, day: number): number {
  return startsAt + day * DAY_MS;
}

/** When each floor opens, by index (0 = ground). */
export function floorOpensAt(unlockDay: readonly number[], startsAt: number): number[] {
  return unlockDay.map((day) => dayOpensAt(startsAt, day));
}

/**
 * How many floors are open at t, counted from the ground up: a floor only counts when every
 * floor below it is open too. 0 before the week starts.
 */
export function unlockedFloorCount(
  unlockDay: readonly number[],
  startsAt: number,
  t: number,
): number {
  if (t < startsAt) return 0;
  const firstLocked = unlockDay.findIndex((day) => t < dayOpensAt(startsAt, day));
  return firstLocked < 0 ? unlockDay.length : firstLocked;
}

/** Getaway routes (exits) are open for dry runs from Thursday 00:00. */
export function getawayOpen(startsAt: number, t: number): boolean {
  return t >= dayOpensAt(startsAt, GETAWAY_DAY);
}

/** True while ranked shots may start: Fri 00:00 ≤ t < Sun 23:59:59. */
export function rankedWindowOpen(startsAt: number, t: number): boolean {
  const w = weekTimes(startsAt);
  return t >= w.rankedOpensAt && t < w.rankedClosesAt;
}

/**
 * Where the clock puts a week: `scheduled` before it starts, `open` until the ranked window
 * closes, `closed` after. (`ranked`, results published, depends on validation, not the clock.)
 */
export type WeekPhase = 'scheduled' | 'open' | 'closed';

export function weekPhase(startsAt: number, t: number): WeekPhase {
  if (t < startsAt) return 'scheduled';
  return t < weekTimes(startsAt).rankedClosesAt ? 'open' : 'closed';
}
