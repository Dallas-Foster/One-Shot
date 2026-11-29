import { describe, expect, it } from 'vitest';
import { MAX_TICKS, WALK_SPEED_UNITS } from '../src/constants';
import { packInput, type Input } from '../src/inputs';
import { createRun } from '../src/run';
import { step } from '../src/step';
import { Dir, Gait, RunStatus, type CreateOpts, type RunState } from '../src/types';
import { centre, tinyBuilding } from './helpers';

const opts: CreateOpts = { seed: 1, entry: 0, unlockedFloors: 2, mode: 'dry' };
const none: Input = {
  dir: 0,
  sneak: false,
  run: false,
  interact: false,
  gadget: 0,
  targetX: 0,
  targetY: 0,
};
const move = (dir: number, extra: Partial<Input> = {}): number =>
  packInput({ ...none, dir, ...extra });

function hold(s: RunState, input: number, n: number): void {
  for (let i = 0; i < n; i++) step(s, input);
}

describe('step', () => {
  it('moves the player by the input and advances the tick', () => {
    const s = createRun(tinyBuilding(), opts);
    const events = step(s, move(Dir.E));
    expect(events.map((e) => e.type)).toEqual(['footstep', 'noise']); // first walking step is heard
    expect(s.tick).toBe(1);
    expect(s.player).toMatchObject({ x: centre(1) + WALK_SPEED_UNITS, y: centre(1), facing: 0 });
    expect(s.player.gait).toBe(Gait.Walk);
    step(s, 0);
    expect(s.tick).toBe(2);
    expect(s.player.gait).toBe(Gait.Still);
    expect(s.player.x).toBe(centre(1) + WALK_SPEED_UNITS);
  });

  it('passes sneak and run through to movement', () => {
    const sneak = createRun(tinyBuilding(), opts);
    step(sneak, move(Dir.S, { sneak: true }));
    expect(sneak.player.gait).toBe(Gait.Sneak);
    const run = createRun(tinyBuilding(), opts);
    step(run, move(Dir.S, { run: true }));
    expect(run.player.gait).toBe(Gait.Run);
  });

  it('treats unknown direction codes in a raw input as no movement', () => {
    const s = createRun(tinyBuilding(), opts);
    for (let dir = 9; dir <= 15; dir++) step(s, dir);
    expect(s.player).toMatchObject({ x: centre(1), y: centre(1), gait: Gait.Still });
    expect(s.tick).toBe(7);
  });

  it('takes the stairs only when the floor above is unlocked', () => {
    const up = createRun(tinyBuilding(), { ...opts, entry: 1 });
    hold(up, move(Dir.E), 25);
    hold(up, move(Dir.N), 20);
    expect(up.player.floor).toBe(1);
    const locked = createRun(tinyBuilding(), { ...opts, entry: 1, unlockedFloors: 1 });
    hold(locked, move(Dir.E), 25);
    hold(locked, move(Dir.N), 20);
    expect(locked.player.floor).toBe(0);
  });

  it('never mutates the building', () => {
    const b = tinyBuilding();
    const before = JSON.stringify(b);
    const s = createRun(b, opts);
    hold(s, move(Dir.SE, { run: true }), 200);
    expect(JSON.stringify(b)).toBe(before);
  });

  it('ends the run as caught at the tick cap', () => {
    const s = createRun(tinyBuilding(), opts);
    hold(s, 0, MAX_TICKS - 1);
    expect(s.status).toBe(RunStatus.Running);
    const events = step(s, 0);
    expect(events).toEqual([{ type: 'caught', by: 'time' }]);
    expect(s.status).toBe(RunStatus.Caught);
    expect(s.tick).toBe(MAX_TICKS);
    expect(s.splits.end).toBe(MAX_TICKS);
    expect(s.splits.lossReason).toBe('caught');
  });

  it('does nothing once the run has ended', () => {
    const s = createRun(tinyBuilding(), opts);
    s.status = RunStatus.Escaped;
    const x = s.player.x;
    expect(step(s, move(Dir.E))).toEqual([]);
    expect(s.tick).toBe(0);
    expect(s.player.x).toBe(x);
  });
});
