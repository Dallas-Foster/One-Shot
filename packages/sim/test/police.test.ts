import { describe, expect, it } from 'vitest';
import { MAX_TICKS, POLICE_CATCH_RADIUS_UNITS, POLICE_SPEED_UNITS } from '../src/constants';
import {
  policeCatches,
  policeClockTicks,
  policeUnitCount,
  spawnOrder,
  spawnPolice,
} from '../src/police';
import { createRun } from '../src/run';
import { runScore } from '../src/scoring';
import { step } from '../src/step';
import { openVault } from '../src/vault';
import { RunStatus, type RunState, type SimEvent } from '../src/types';
import { centre, inputOf, placePlayer, run, tinyBuilding } from './helpers';

const idle = inputOf();

/** Tiny building without guards or cameras; the player waits at (2, 4) on floor 1. */
function policeRun(unlockedFloors = 2): RunState {
  const b = tinyBuilding();
  b.guards = [];
  b.cameras = [];
  const s = createRun(b, { seed: 1, entry: 0, unlockedFloors, mode: 'ranked' });
  placePlayer(s, unlockedFloors - 1, 2, 4);
  return s;
}

describe('police clock length and unit count', () => {
  it('is 2,700 / 2,250 / 1,800 ticks at Heat 0 / 50 / 100', () => {
    expect(policeClockTicks(0)).toBe(2700);
    expect(policeClockTicks(50)).toBe(2250);
    expect(policeClockTicks(100)).toBe(1800);
  });

  it('spawns 1 + Heat ÷ 25 units', () => {
    expect(policeUnitCount(0)).toBe(1);
    expect(policeUnitCount(24)).toBe(1);
    expect(policeUnitCount(25)).toBe(2);
    expect(policeUnitCount(99)).toBe(4);
    expect(policeUnitCount(100)).toBe(5);
  });
});

describe('police clock', () => {
  it('starts when the vault opens, using Heat at that moment, and spawns when it runs out', () => {
    const s = policeRun();
    s.heat = 50;
    openVault(s, []);
    expect(step(s, idle)).toContainEqual({ type: 'police-clock', ticks: 2250 });
    expect(s.police.clock).toBe(2250);
    run(s, idle, 2249);
    expect(s.police).toMatchObject({ clock: 1, spawned: false, units: [] });
    expect(step(s, idle)).toContainEqual({ type: 'police-spawn', count: 3 });
    expect(s.police.clock).toBe(0);
    expect(s.police.units).toHaveLength(3);
    expect(s.police.units[0]).toMatchObject({ floor: 0, x: centre(8), y: centre(1) });
    // The clock never restarts.
    const later = run(s, idle, 5);
    expect(later.some((e) => e.type === 'police-clock' || e.type === 'police-spawn')).toBe(false);
  });

  it('starts early at Heat 75 before the vault opens, not at 74', () => {
    const hot = policeRun();
    hot.heat = 75;
    expect(step(hot, idle)).toContainEqual({ type: 'police-clock', ticks: 2025 });
    const warm = policeRun();
    warm.heat = 74;
    step(warm, idle);
    expect(warm.police.clock).toBe(-1);
  });
});

describe('police spawns', () => {
  it('orders spawns nearest the player: floors away, then distance, then array order', () => {
    const s = policeRun();
    s.building.policeSpawns = [
      { floor: 0, x: 8, y: 1 },
      { floor: 1, x: 10, y: 4 },
      { floor: 1, x: 3, y: 4 },
      { floor: 0, x: 1, y: 1 },
      { floor: 1, x: 3, y: 4 },
    ];
    expect(spawnOrder(s)).toEqual([2, 4, 1, 3, 0]);
    expect(spawnPolice(s, 6)).toBe(6);
    expect(s.police.units.map((u) => [u.floor, u.x, u.y])).toEqual([
      [1, centre(3), centre(4)],
      [1, centre(3), centre(4)],
      [1, centre(10), centre(4)],
      [0, centre(1), centre(1)],
      [0, centre(8), centre(1)],
      [1, centre(3), centre(4)], // wraps round
    ]);
  });

  it('skips spawns on locked floors', () => {
    const s = policeRun(1);
    s.building.policeSpawns = [
      { floor: 1, x: 3, y: 4 },
      { floor: 0, x: 8, y: 1 },
      { floor: 0, x: 1, y: 1 },
    ];
    expect(spawnOrder(s)).toEqual([2, 1]);
    s.building.policeSpawns = [{ floor: 1, x: 3, y: 4 }];
    expect(spawnPolice(s, 2)).toBe(0);
    expect(s.police.units).toEqual([]);
  });
});

describe('police pursuit and catch', () => {
  it('chases on the same floor at police speed', () => {
    const s = policeRun();
    placePlayer(s, 1, 9, 4);
    s.police.units.push({
      floor: 1,
      x: centre(2),
      y: centre(4),
      facing: 180,
      path: [],
      pathIndex: 0,
    });
    step(s, idle);
    expect(s.police.units[0]).toMatchObject({ x: centre(2) + POLICE_SPEED_UNITS, y: centre(4) });
    expect(s.police.units[0]?.facing).toBe(0);
  });

  it('catches within 600 units on the same floor only', () => {
    const s = policeRun();
    const p = s.player;
    s.police.units = [
      {
        floor: 1,
        x: p.x + POLICE_CATCH_RADIUS_UNITS + 1,
        y: p.y,
        facing: 0,
        path: [],
        pathIndex: 0,
      },
    ];
    expect(policeCatches(s)).toBe(false);
    const u = s.police.units[0];
    if (u === undefined) throw new Error('no unit');
    u.x = p.x + POLICE_CATCH_RADIUS_UNITS;
    expect(policeCatches(s)).toBe(true);
    u.floor = 0;
    expect(policeCatches(s)).toBe(false);
  });

  it('takes the stairs to the player and catches them; caught keeps 25%', () => {
    const s = policeRun();
    s.player.carriedValue = 650;
    spawnPolice(s, 1); // floor 0 (8, 1); the stairs up are at (10, 5)
    const u = s.police.units[0];
    if (u === undefined) throw new Error('no unit');
    const events: SimEvent[] = [];
    let climbedAt: [number, number] | null = null;
    for (let i = 0; i < 400 && s.status === RunStatus.Running; i++) {
      events.push(...step(s, idle));
      if (climbedAt === null && u.floor === 1)
        climbedAt = [Math.trunc(u.x / 1000), Math.trunc(u.y / 1000)];
    }
    expect(climbedAt).toEqual([10, 5]);
    expect(s.status).toBe(RunStatus.Caught);
    expect(events).toContainEqual({ type: 'caught', by: 'police' });
    expect(s.splits.lossReason).toBe('caught');
    // 25% of $650K, × the ticks left of the cap.
    expect(runScore(s)).toBe(Math.trunc((162_500 * (MAX_TICKS - s.tick)) / MAX_TICKS));
  });
});
