import { describe, expect, it } from 'vitest';
import * as C from '../src/constants';
import { cosDeg, TRIG_SCALE } from '../src/fixed';

// These tests tie constants to the spec text they come from. If one fails after a tuning
// change, update the spec and this test together; never change a value just to pass a test.

function leaves(value: unknown, path: string): [string, unknown][] {
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([k, v]) => leaves(v, `${path}.${k}`));
  }
  return [[path, value]];
}

describe('constants', () => {
  it('are all safe integers', () => {
    const all = Object.entries(C).flatMap(([name, v]) => leaves(v, name));
    expect(all.length).toBeGreaterThan(80);
    for (const [name, v] of all) {
      expect(Number.isSafeInteger(v), name).toBe(true);
    }
  });

  it('match the time and space rules', () => {
    expect(C.SUB).toBe(1000);
    expect(C.TICK_HZ).toBe(30);
    expect(C.MAX_TICKS).toBe(10 * 60 * C.TICK_HZ);
  });

  it('walk speed is 3 tiles per second', () => {
    expect(C.WALK_SPEED_UNITS * C.TICK_HZ).toBe(3 * C.SUB);
    expect(C.SNEAK_SPEED_UNITS).toBeLessThan(C.WALK_SPEED_UNITS);
    expect(C.RUN_SPEED_UNITS).toBeGreaterThan(C.WALK_SPEED_UNITS);
  });

  it('diagonal factor equals cos 45° from the table', () => {
    expect((C.DIAGONAL_NUM * TRIG_SCALE) / C.DIAGONAL_DEN).toBe(cosDeg(45));
  });

  it('carry slowdown at max carry is 52%, above the 40% floor', () => {
    const atMax = 100 - C.CARRY_SLOW_PCT_PER_HALF_UNIT * C.MAX_CARRY_HALF_UNITS;
    expect(atMax).toBe(52);
    expect(atMax).toBeGreaterThan(C.CARRY_MIN_SPEED_PCT);
    expect(C.LOOT_HALF_UNITS).toEqual({ cash: 2, bonds: 1, gold: 4 });
  });

  it('police clock is 90 s at Heat 0 and 60 s at Heat 100', () => {
    const clock = (heat: number) =>
      C.POLICE_CLOCK_BASE_TICKS - C.POLICE_CLOCK_PER_HEAT_TICKS * heat;
    expect(clock(0)).toBe(90 * C.TICK_HZ);
    expect(clock(50)).toBe(2250);
    expect(clock(C.HEAT_MAX)).toBe(60 * C.TICK_HZ);
    expect(C.POLICE_UNITS_BASE + Math.trunc(C.HEAT_MAX / C.POLICE_HEAT_PER_UNIT)).toBe(5);
  });

  it('loot values and charges match the spec', () => {
    expect(C.LOOT_VALUE).toEqual({ cash: 250, bonds: 400, gold: 600 });
    expect(C.GADGET_CHARGES).toEqual({ decoy: 2, emp: 1, smoke: 2, cutter: 2 });
  });
});
