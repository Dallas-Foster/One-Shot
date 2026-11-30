import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  GETAWAY_DAY,
  RANKED_OPENS_DAY,
  WEEK_MS,
  dayOpensAt,
  floorOpensAt,
  getawayOpen,
  isWeekStart,
  rankedWindowOpen,
  unlockedFloorCount,
  weekDay,
  weekPhase,
  weekStart,
  weekTimes,
} from '../src/week';

const utc = (y: number, m: number, d: number, h = 0, min = 0, s = 0, ms = 0) =>
  Date.UTC(y, m - 1, d, h, min, s, ms);

const MON = utc(2026, 11, 30); // Monday 30 November 2026
const H = 3_600_000;

describe('weekStart / weekDay', () => {
  it('finds Monday 00:00 UTC for every moment of the week', () => {
    for (let ms = 0; ms < WEEK_MS; ms += 7 * H + 13) {
      expect(weekStart(MON + ms)).toBe(MON);
    }
    expect(weekStart(MON + WEEK_MS - 1)).toBe(MON);
    expect(weekStart(MON + WEEK_MS)).toBe(MON + WEEK_MS);
    expect(weekStart(MON - 1)).toBe(MON - WEEK_MS);
  });

  it('agrees with Date for each day of the week', () => {
    for (let d = 0; d < 7; d++) {
      const t = MON + d * DAY_MS + 15 * H;
      expect(weekDay(t)).toBe(d);
      expect((new Date(t).getUTCDay() + 6) % 7).toBe(d);
    }
  });

  it('crosses month, year and leap-day boundaries', () => {
    expect(weekStart(utc(2027, 1, 1, 9))).toBe(utc(2026, 12, 28)); // Fri 1 Jan → Mon 28 Dec
    expect(weekStart(utc(2024, 2, 29, 23, 59))).toBe(utc(2024, 2, 26)); // leap day
    expect(weekStart(utc(2024, 3, 3, 23, 59, 59, 999))).toBe(utc(2024, 2, 26)); // Sunday
    expect(weekStart(utc(2024, 3, 4))).toBe(utc(2024, 3, 4));
  });

  it('handles times before the first Monday after the epoch', () => {
    expect(weekStart(utc(1970, 1, 5))).toBe(utc(1970, 1, 5));
    expect(weekStart(0)).toBe(utc(1969, 12, 29));
    expect(weekDay(0)).toBe(3); // 1 Jan 1970 was a Thursday
  });

  it('recognises week starts', () => {
    expect(isWeekStart(MON)).toBe(true);
    expect(isWeekStart(MON + 1)).toBe(false);
    expect(isWeekStart(MON + DAY_MS)).toBe(false);
    expect(isWeekStart(MON + 0.5)).toBe(false);
  });
});

describe('weekTimes', () => {
  it('puts the ranked window at Fri 00:00 – Sun 23:59:59', () => {
    expect(weekTimes(MON)).toEqual({
      startsAt: MON,
      rankedOpensAt: utc(2026, 12, 4),
      rankedClosesAt: utc(2026, 12, 6, 23, 59, 59),
      endsAt: utc(2026, 12, 7),
    });
  });

  it('rejects a start that is not Monday 00:00 UTC', () => {
    expect(() => weekTimes(MON + H)).toThrow(RangeError);
    expect(() => weekTimes(MON + DAY_MS)).toThrow(/Monday/);
  });
});

describe('floor unlocks', () => {
  const unlockDay = [0, 1, 2];

  it('opens floors at midnight on their day', () => {
    expect(floorOpensAt(unlockDay, MON)).toEqual([MON, MON + DAY_MS, MON + 2 * DAY_MS]);
    expect(dayOpensAt(MON, 3)).toBe(utc(2026, 12, 3));
  });

  it('counts open floors Mon → Sun and is 0 before the week', () => {
    expect(unlockedFloorCount(unlockDay, MON, MON - 1)).toBe(0);
    expect(unlockedFloorCount(unlockDay, MON, MON)).toBe(1);
    expect(unlockedFloorCount(unlockDay, MON, MON + DAY_MS - 1)).toBe(1);
    expect(unlockedFloorCount(unlockDay, MON, MON + DAY_MS)).toBe(2);
    expect(unlockedFloorCount(unlockDay, MON, MON + 2 * DAY_MS - 1)).toBe(2);
    expect(unlockedFloorCount(unlockDay, MON, MON + 2 * DAY_MS)).toBe(3);
    expect(unlockedFloorCount(unlockDay, MON, MON + WEEK_MS - 1)).toBe(3);
    expect(unlockedFloorCount(unlockDay, MON, MON + 30 * WEEK_MS)).toBe(3);
  });

  it('only counts a floor once every floor below it is open', () => {
    expect(unlockedFloorCount([0, 2, 1], MON, MON + DAY_MS)).toBe(1);
    expect(unlockedFloorCount([0, 2, 1], MON, MON + 2 * DAY_MS)).toBe(3);
    expect(unlockedFloorCount([0, 0, 0], MON, MON)).toBe(3);
    expect(unlockedFloorCount([1], MON, MON)).toBe(0);
  });
});

describe('getaway and ranked window', () => {
  it('opens getaway routes on Thursday', () => {
    expect(GETAWAY_DAY).toBe(3);
    expect(getawayOpen(MON, utc(2026, 12, 2, 23, 59, 59, 999))).toBe(false);
    expect(getawayOpen(MON, utc(2026, 12, 3))).toBe(true);
    expect(getawayOpen(MON, utc(2026, 12, 6, 12))).toBe(true);
  });

  it('opens the ranked window Fri 00:00 and closes it at Sun 23:59:59', () => {
    expect(RANKED_OPENS_DAY).toBe(4);
    expect(rankedWindowOpen(MON, MON)).toBe(false);
    expect(rankedWindowOpen(MON, utc(2026, 12, 3, 23, 59, 59, 999))).toBe(false);
    expect(rankedWindowOpen(MON, utc(2026, 12, 4))).toBe(true);
    expect(rankedWindowOpen(MON, utc(2026, 12, 6, 23, 59, 58, 999))).toBe(true);
    expect(rankedWindowOpen(MON, utc(2026, 12, 6, 23, 59, 59))).toBe(false);
    expect(rankedWindowOpen(MON, utc(2026, 12, 7))).toBe(false);
    expect(rankedWindowOpen(MON, MON - DAY_MS)).toBe(false);
  });

  it('phases a week by the clock', () => {
    expect(weekPhase(MON, MON - 1)).toBe('scheduled');
    expect(weekPhase(MON, MON)).toBe('open');
    expect(weekPhase(MON, utc(2026, 12, 6, 23, 59, 58, 999))).toBe('open');
    expect(weekPhase(MON, utc(2026, 12, 6, 23, 59, 59))).toBe('closed');
    expect(weekPhase(MON, MON + 5 * WEEK_MS)).toBe('closed');
  });
});
