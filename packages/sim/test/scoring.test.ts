import { describe, expect, it } from 'vitest';
import { createRun } from '../src/run';
import {
  compareRuns,
  endCaught,
  endEscaped,
  leftInVault,
  runScore,
  scoreFor,
  type RankedRun,
} from '../src/scoring';
import { RunStatus, type CreateOpts, type SimEvent } from '../src/types';
import { tinyBuilding } from './helpers';

const opts: CreateOpts = { seed: 8, entry: 1, unlockedFloors: 2, mode: 'ranked' };

describe('scoreFor and runScore', () => {
  it('a clean escape scores ×1.2, a spotted escape scores the carried value', () => {
    expect(scoreFor(1250, RunStatus.Escaped, true)).toBe(1500);
    expect(scoreFor(1250, RunStatus.Escaped, false)).toBe(1250);
    expect(scoreFor(401, RunStatus.Escaped, true)).toBe(481); // 481.2 truncates
  });

  it('caught keeps 25%, clean or not; an unfinished run scores 0', () => {
    expect(scoreFor(1250, RunStatus.Caught, true)).toBe(312); // 312.5 truncates
    expect(scoreFor(1250, RunStatus.Caught, false)).toBe(312);
    expect(scoreFor(600, RunStatus.Caught, false)).toBe(150);
    expect(scoreFor(1250, RunStatus.Running, true)).toBe(0);
  });

  it('runScore reads the run state', () => {
    const s = createRun(tinyBuilding(), opts);
    s.player.carriedValue = 850;
    expect(runScore(s)).toBe(0);
    endEscaped(s, 0, []);
    expect(runScore(s)).toBe(1020);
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
