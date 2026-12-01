// T13: device storage (first visit, settings, practice best) and the week calendar.
import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  atWeekDay,
  floorUnlocks,
  formatCountdown,
  rankedOpen,
  unlockedFloorCount,
  weekDay,
  weekStart,
} from '../src/app/calendar';
import {
  DEFAULT_SETTINGS,
  isFirstVisit,
  loadSettings,
  markRookieDone,
  memoryStore,
  parseSettings,
  practiceBest,
  recordPractice,
  saveSettings,
  type KeyValueStore,
} from '../src/app/storage';
import { DEFAULT_KEYS, rebind } from '../src/game/keys';
import type { RunResult } from '../src/game/result';

const dry = (score: number): RunResult => ({
  mode: 'dry',
  buildingId: 'building-001',
  buildingName: 'B',
  entry: 0,
  escaped: true,
  clean: false,
  score,
  carried: score,
  bags: 1,
  ticks: 100,
  phases: { infiltrate: null, crack: null, loot: null, getaway: null },
  leftInVault: 0,
  vaultOpened: false,
});

describe('storage', () => {
  it('treats a visit as first until the rookie job is done', () => {
    const s = memoryStore();
    expect(isFirstVisit(s)).toBe(true);
    markRookieDone(s);
    expect(isFirstVisit(s)).toBe(false);
  });

  it('round-trips settings and repairs bad stored values', () => {
    const s = memoryStore();
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
    const keys = rebind(DEFAULT_KEYS, 'sneak', 0, 'ControlLeft');
    saveSettings(s, { volume: 35, bloom: false, keys, stats: true });
    expect(loadSettings(s)).toEqual({ volume: 35, bloom: false, keys, stats: true });
    expect(parseSettings('{"volume": 250, "bloom": "yes"}')).toEqual({
      volume: 100,
      bloom: true,
      keys: DEFAULT_KEYS,
      stats: null,
    });
    expect(parseSettings('{"volume": -4}')).toEqual({
      volume: 0,
      bloom: true,
      keys: DEFAULT_KEYS,
      stats: null,
    });
    expect(parseSettings('not json')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('null')).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps the best practice score per building and returns the previous best', () => {
    const s = memoryStore();
    expect(practiceBest(s, 'building-001')).toBeNull();
    expect(recordPractice(s, dry(500))).toBeNull();
    expect(recordPractice(s, dry(300))).toBe(500);
    expect(practiceBest(s, 'building-001')).toBe(500);
    expect(recordPractice(s, dry(900))).toBe(500);
    expect(practiceBest(s, 'building-001')).toBe(900);
    expect(practiceBest(s, 'rookie')).toBeNull();
  });

  it('survives storage that throws on write', () => {
    const broken: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(() => markRookieDone(broken)).not.toThrow();
    expect(() => saveSettings(broken, DEFAULT_SETTINGS)).not.toThrow();
    expect(() => recordPractice(broken, dry(1))).not.toThrow();
  });
});

describe('week calendar', () => {
  // Wednesday 2026-11-25 15:30 UTC; its week starts Monday 2026-11-23.
  const WED = Date.UTC(2026, 10, 25, 15, 30);
  const MON = Date.UTC(2026, 10, 23);

  it('finds the UTC Monday and weekday', () => {
    expect(weekStart(WED)).toBe(MON);
    expect(weekDay(WED)).toBe(2);
    expect(weekDay(Date.UTC(2026, 10, 29, 23, 59))).toBe(6); // Sunday
    expect(weekStart(Date.UTC(2026, 10, 29, 23, 59))).toBe(MON);
    expect(weekDay(Date.UTC(2026, 10, 30))).toBe(0); // next Monday
    expect(weekDay(atWeekDay(WED, 5))).toBe(5);
  });

  it('opens floors on their unlock day and counts open floors from the ground up', () => {
    const tue = MON + DAY_MS + 6 * 3_600_000;
    expect(floorUnlocks([0, 1, 2], tue)).toEqual([
      { floor: 0, open: true, opensInMs: 0 },
      { floor: 1, open: true, opensInMs: 0 },
      { floor: 2, open: false, opensInMs: 18 * 3_600_000 },
    ]);
    expect(unlockedFloorCount([0, 1, 2], MON)).toBe(1);
    expect(unlockedFloorCount([0, 1, 2], tue)).toBe(2);
    expect(unlockedFloorCount([0, 1, 2], WED)).toBe(3);
    expect(unlockedFloorCount([1, 2], MON)).toBe(1); // never fewer than one
  });

  it('opens the ranked window Friday to Sunday', () => {
    expect(rankedOpen(atWeekDay(WED, 3))).toBe(false);
    expect(rankedOpen(MON + 4 * DAY_MS)).toBe(true);
    expect(rankedOpen(atWeekDay(WED, 6))).toBe(true);
  });

  it('formats countdowns', () => {
    expect(formatCountdown(DAY_MS + 4 * 3_600_000 + 5)).toBe('1d 4h');
    expect(formatCountdown(3 * 3_600_000 + 12 * 60_000)).toBe('3h 12m');
    expect(formatCountdown(12 * 60_000)).toBe('12m');
    expect(formatCountdown(5_000)).toBe('<1m');
  });
});
