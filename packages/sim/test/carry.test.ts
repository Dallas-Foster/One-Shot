import { describe, expect, it } from 'vitest';
import {
  CARRY_MIN_SPEED_PCT,
  MAX_CARRY_HALF_UNITS,
  RUN_SPEED_UNITS,
  SNEAK_SPEED_UNITS,
  WALK_SPEED_UNITS,
} from '../src/constants';
import { carrySpeed, carrySpeedPct, movePlayer, type Mover } from '../src/movement';
import { step } from '../src/step';
import { Dir, Gait } from '../src/types';
import { centre, inputOf, rowsGrid } from './helpers';
import { lootRun } from './interact-helpers';

const OPEN = rowsGrid([
  ['111111111', ...Array.from({ length: 7 }, () => '100000001'), '111111111'],
]);

function mover(carryHalfUnits: number): Mover {
  return { floor: 0, x: centre(4), y: centre(4), facing: 0, gait: Gait.Still, carryHalfUnits };
}

/** Units moved along x in one tick heading east, and along each axis heading south-east. */
function moved(
  carryHalfUnits: number,
  sneak = false,
  run = false,
): { straight: number; diag: number } {
  const a = mover(carryHalfUnits);
  movePlayer(OPEN, a, { dir: Dir.E, sneak, run });
  const b = mover(carryHalfUnits);
  movePlayer(OPEN, b, { dir: Dir.SE, sneak, run });
  return { straight: a.x - centre(4), diag: b.y - centre(4) };
}

describe('carry slowdown', () => {
  it('speed percent is 100 − 4 × halfUnits: 100 at 0, 84 at 4, 52 at 12', () => {
    expect(carrySpeedPct(0)).toBe(100);
    expect(carrySpeedPct(4)).toBe(84);
    expect(carrySpeedPct(12)).toBe(52);
    expect(carrySpeedPct(MAX_CARRY_HALF_UNITS)).toBe(52);
  });

  it('never drops below the 40% floor', () => {
    expect(carrySpeedPct(15)).toBe(CARRY_MIN_SPEED_PCT);
    expect(carrySpeedPct(16)).toBe(CARRY_MIN_SPEED_PCT);
    expect(carrySpeedPct(100)).toBe(CARRY_MIN_SPEED_PCT);
  });

  it('slows each gait with truncation', () => {
    expect(carrySpeed(WALK_SPEED_UNITS, 0)).toBe(100);
    expect(carrySpeed(WALK_SPEED_UNITS, 4)).toBe(84);
    expect(carrySpeed(WALK_SPEED_UNITS, 12)).toBe(52);
    expect(carrySpeed(RUN_SPEED_UNITS, 4)).toBe(140); // 167 × 84 / 100 = 140.28
    expect(carrySpeed(RUN_SPEED_UNITS, 12)).toBe(86); // 167 × 52 / 100 = 86.84
    expect(carrySpeed(SNEAK_SPEED_UNITS, 12)).toBe(26);
  });

  it('movement uses the slowed speed at 0, 4 and 12 half-units, diagonals included', () => {
    expect(moved(0)).toEqual({ straight: 100, diag: 70 });
    expect(moved(4)).toEqual({ straight: 84, diag: 59 }); // 84 × 707 / 1000 = 59.388
    expect(moved(12)).toEqual({ straight: 52, diag: 36 }); // 52 × 707 / 1000 = 36.764
    expect(moved(12, false, true)).toEqual({ straight: 86, diag: 60 });
    expect(moved(12, true)).toEqual({ straight: 26, diag: 18 });
  });

  it('picking up loot in a run slows the player from the next tick', () => {
    const s = lootRun(['gold']);
    for (let i = 0; i < 15; i++) step(s, inputOf({ interact: true }));
    expect(s.player.carryHalfUnits).toBe(4);
    const x0 = s.player.x;
    step(s, inputOf({ dir: Dir.E }));
    expect(s.player.x - x0).toBe(84);
  });
});
