import { describe, expect, it } from 'vitest';
import { MAX_TICKS } from '../src/constants';
import { createRun } from '../src/run';
import {
  compareRuns,
  endCaught,
  endEscaped,
  leftInVault,
  moneyKept,
  runScore,
  scoreFor,
  speedMultiplier,
  timeLeft,
  type RankedRun,
} from '../src/scoring';
import { RunStatus, type CreateOpts, type SimEvent } from '../src/types';
import { tinyBuilding } from './helpers';

const opts: CreateOpts = { seed: 8, entry: 1, unlockedFloors: 2, mode: 'ranked' };

describe('moneyKept, scoreFor and runScore', () => {
  it('a clean escape keeps ×1.2 in dollars, a spotted escape the carried value', () => {
    expect(moneyKept(1250, RunStatus.Escaped, true)).toBe(1_500_000);
    expect(moneyKept(1250, RunStatus.Escaped, false)).toBe(1_250_000);
    expect(moneyKept(401, RunStatus.Escaped, true)).toBe(481_200); // exact in dollars
  });

  it('caught keeps 25%, clean or not; an unfinished run keeps 0', () => {
    expect(moneyKept(1250, RunStatus.Caught, true)).toBe(312_500);
    expect(moneyKept(1250, RunStatus.Caught, false)).toBe(312_500);
    expect(moneyKept(1250, RunStatus.Running, true)).toBe(0);
  });

  it('multiplies an escape by ×2.00 at once down to ×1.00 at the 10-minute cap', () => {
    expect(timeLeft(0)).toBe(MAX_TICKS);
    expect(timeLeft(MAX_TICKS + 5)).toBe(0);
    expect(speedMultiplier(RunStatus.Escaped, 0)).toBe(20_000); // ×2.00
    expect(speedMultiplier(RunStatus.Escaped, 3 * 60 * 30)).toBe(17_000); // ×1.70 at 3:00
    expect(speedMultiplier(RunStatus.Escaped, MAX_TICKS)).toBe(10_000); // ×1.00 at the cap
    expect(speedMultiplier(RunStatus.Caught, 30)).toBe(10_000); // no speed bonus when caught
    // A clean $600K = 720,000 kept.
    expect(scoreFor(600, RunStatus.Escaped, true, 3 * 60 * 30)).toBe(1_224_000); // ×1.70
    expect(scoreFor(600, RunStatus.Escaped, true, 5 * 60 * 30)).toBe(1_080_000); // ×1.50
    expect(scoreFor(600, RunStatus.Escaped, true, 5401)).toBe(1_223_960); // one tick slower
    expect(scoreFor(401, RunStatus.Escaped, false, 7)).toBe(801_844); // 400,844.05 bonus truncates
    expect(scoreFor(1250, RunStatus.Caught, false, 600)).toBe(312_500); // 25% at ×1.00
    expect(scoreFor(1250, RunStatus.Caught, false, MAX_TICKS)).toBe(312_500); // the tick cap
    expect(scoreFor(1250, RunStatus.Running, true, 10)).toBe(0);
  });

  it('runScore reads the run state at the end tick', () => {
    const s = createRun(tinyBuilding(), opts);
    s.player.carriedValue = 850;
    s.tick = 1799; // ends on tick 1800 (1:00): 90% kept
    expect(runScore(s)).toBe(0);
    endEscaped(s, 0, []);
    expect(runScore(s)).toBe(1_938_000); // $850K × 1.2 × 1.90
  });
});

describe('compareRuns', () => {
  it('ranks higher scores first and breaks ties by fewer ticks', () => {
    const runs: RankedRun[] = [
      { score: 500, ticks: 4000 },
      { score: 900, ticks: 6000 },
      { score: 500, ticks: 3100 },
      { score: 0, ticks: 100 },
      { score: 900, ticks: 5999 },
    ];
    expect(runs.slice().sort(compareRuns)).toEqual([
      { score: 900, ticks: 5999 },
      { score: 900, ticks: 6000 },
      { score: 500, ticks: 3100 },
      { score: 500, ticks: 4000 },
      { score: 0, ticks: 100 },
    ]);
    expect(compareRuns({ score: 7, ticks: 10 }, { score: 7, ticks: 10 })).toBe(0);
  });
});

describe('run end and splits', () => {
  it('leftInVault counts untaken vault loot only', () => {
    const s = createRun(tinyBuilding(), opts);
    expect(leftInVault(s)).toBe(600); // the tiny building's one vault gold
    s.lootTaken[2] = true;
    expect(leftInVault(s)).toBe(0);
    s.lootTaken[0] = false; // non-vault loot never counts
    expect(leftInVault(s)).toBe(0);
  });

  it('caught: end tick, money left in the vault, loss reason caught', () => {
    const s = createRun(tinyBuilding(), opts);
    s.tick = 41;
    const events: SimEvent[] = [];
    endCaught(s, 'police', events);
    expect(events).toEqual([{ type: 'caught', by: 'police' }]);
    expect(s.status).toBe(RunStatus.Caught);
    expect(s.splits).toMatchObject({ end: 42, leftInVault: 600, lossReason: 'caught' });
  });

  it('escape: no loss reason when clean, clean-missed when not', () => {
    const clean = createRun(tinyBuilding(), opts);
    endEscaped(clean, 0, []);
    expect(clean.splits).toMatchObject({ end: 1, lossReason: null });

    const spotted = createRun(tinyBuilding(), opts);
    spotted.clean = false;
    const events: SimEvent[] = [];
    endEscaped(spotted, 0, events);
    expect(events).toEqual([{ type: 'escaped', exit: 0 }]);
    expect(spotted.splits.lossReason).toBe('clean-missed');
  });

  it('only the first ending counts', () => {
    const s = createRun(tinyBuilding(), opts);
    const events: SimEvent[] = [];
    endCaught(s, 'guard', events);
    endEscaped(s, 0, events);
    endCaught(s, 'time', events);
    expect(events).toEqual([{ type: 'caught', by: 'guard' }]);
    expect(s.status).toBe(RunStatus.Caught);
  });
});
