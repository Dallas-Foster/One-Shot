import { describe, expect, it } from 'vitest';
import { RunStatus, createRun, getView, type RunView } from '@one-job/sim';
import { lerpAngleDeg, lerpPose } from '../src/game/interp';
import {
  formatClock,
  formatMoney,
  formatScore,
  resultLines,
  scoreBreakdown,
  formatDollars,
  formatMultiplier,
} from '../src/ui/format';
import { fpsOf } from '../src/ui/fps';
import { overlayText } from '../src/ui/overlay';
import { building1 } from './helpers';

const baseView = (): RunView => {
  const b = building1();
  return getView(createRun(b, { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));
};

describe('interpolation', () => {
  it('lerps angles the short way round', () => {
    expect(lerpAngleDeg(350, 10, 0.5)).toBeCloseTo(0);
    expect(lerpAngleDeg(10, 350, 0.5)).toBeCloseTo(0);
    expect(lerpAngleDeg(0, 90, 0.5)).toBeCloseTo(45);
    expect(lerpAngleDeg(90, 270, 1)).toBeCloseTo(270);
  });

  it('lerps positions on the same floor and snaps across floors', () => {
    const a = { floor: 0, x: 1000, y: 2000, facing: 0 };
    expect(lerpPose(a, { ...a, x: 2000 }, 0.25)).toMatchObject({ x: 1250, y: 2000 });
    expect(lerpPose(a, { ...a, floor: 1, x: 5000 }, 0.25)).toMatchObject({ floor: 1, x: 5000 });
    expect(lerpPose(undefined, a, 0.5)).toEqual(a);
  });
});

describe('formatting', () => {
  it('formats money in thousands and clocks in m:ss', () => {
    expect(formatMoney(0)).toBe('$0K');
    expect(formatMoney(850)).toBe('$850K');
    expect(formatMoney(4180)).toBe('$4.18M');
    expect(formatMoney(1045)).toBe('$1.05M'); // toFixed would say $1.04M
  });

  it('formats scores in points with how they were made', () => {
    expect(formatScore(1_224_000)).toBe('1,224,000 pts');
    expect(formatScore(0)).toBe('0 pts');
    expect(formatDollars(720_000)).toBe('$720,000');
    expect(formatMultiplier(17_000)).toBe('×1.70');
    expect(formatMultiplier(18_416)).toBe('×1.84');
    expect(formatMultiplier(20_000)).toBe('×2.00');
    expect(scoreBreakdown(600, RunStatus.Escaped, true, 5400)).toBe(
      '$720,000 kept ×1.70 speed (3:00)',
    );
    expect(scoreBreakdown(600, RunStatus.Caught, false, 5400)).toBe(
      '$150,000 kept, no speed bonus when caught',
    );
    expect(scoreBreakdown(0, RunStatus.Escaped, true, 5400)).toBe('');
    expect(formatMoney(1000)).toBe('$1.00M');
    expect(formatMoney(12_999)).toBe('$13.00M');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(1)).toBe('0:01');
    expect(formatClock(30 * 75)).toBe('1:15');
  });

  it('has a result only once the run ends', () => {
    const v = baseView();
    expect(resultLines(v)).toBeNull();
    const won = {
      ...v,
      status: RunStatus.Escaped,
      clean: false,
      tick: 900,
      player: { ...v.player, carriedValue: 2000 },
    };
    // $2M kept ×1.95 speed for 0:30.
    expect(resultLines(won)).toEqual({ title: 'ESCAPED', detail: '3,900,000 pts in 0:30' });
    expect(resultLines({ ...v, status: RunStatus.Caught })?.title).toBe('CAUGHT');
  });

  it('overlay shows the result once the run ends, otherwise nothing', () => {
    const v = baseView();
    expect(overlayText(v)).toBe('');
    expect(overlayText({ ...v, status: RunStatus.Caught })).toContain('CAUGHT');
  });

  it('fpsOf counts frames per second', () => {
    expect(fpsOf(30, 500)).toBe(60);
    expect(fpsOf(10, 0)).toBe(0);
  });
});
