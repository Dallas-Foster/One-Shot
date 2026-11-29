import { describe, expect, it } from 'vitest';
import { MAX_TICKS } from '../src/constants';
import { hash } from '../src/hash';
import { encodeInputs, packInput, type Input } from '../src/inputs';
import { replay, runScore } from '../src/replay';
import { createRun } from '../src/run';
import { step } from '../src/step';
import { Dir, RunStatus, type CreateOpts } from '../src/types';
import { tinyBuilding } from './helpers';

const opts: CreateOpts = { seed: 8, entry: 1, unlockedFloors: 2, mode: 'ranked' };
const none: Input = {
  dir: 0,
  sneak: false,
  run: false,
  interact: false,
  gadget: 0,
  targetX: 0,
  targetY: 0,
};
const move = (dir: number, run = false): number => packInput({ ...none, dir, run });

function script(): number[] {
  const inputs: number[] = [];
  const add = (input: number, n: number): void => {
    for (let i = 0; i < n; i++) inputs.push(input);
  };
  add(move(Dir.E), 25);
  add(move(Dir.N, true), 20); // up the stairs
  add(move(Dir.W), 40);
  add(0, 10);
  add(move(Dir.SW), 30);
  return inputs;
}

describe('replay', () => {
  it('reproduces the live run', () => {
    const b = tinyBuilding();
    const inputs = script();
    const live = createRun(b, opts);
    for (const input of inputs) step(live, input);
    const r = replay(b, opts, encodeInputs(inputs));
    expect(r.finalHash).toBe(hash(live));
    expect(r.ticks).toBe(inputs.length);
    expect(live.player.floor).toBe(1);
    expect(r).toMatchObject({ score: 0, clean: true, caught: false });
    expect(r.splits).toEqual(live.splits);
  });

  it('calls onTick after every step with the live state', () => {
    const inputs = script();
    const ticks: number[] = [];
    const r = replay(tinyBuilding(), opts, encodeInputs(inputs), (s) => ticks.push(s.tick));
    expect(ticks).toEqual(inputs.map((_, i) => i + 1));
    expect(r.ticks).toBe(inputs.length);
  });

  it('detects a single changed input', () => {
    const inputs = script();
    const a = replay(tinyBuilding(), opts, encodeInputs(inputs));
    inputs[100] = move(Dir.E);
    const b = replay(tinyBuilding(), opts, encodeInputs(inputs));
    expect(b.finalHash).not.toBe(a.finalHash);
  });

  it('reports a run that hits the tick cap as caught', () => {
    // Entry 0 is walled off from the guard's room, so standing still is never seen.
    const still = encodeInputs(Array<number>(MAX_TICKS).fill(0));
    const r = replay(tinyBuilding(), { ...opts, entry: 0 }, still);
    expect(r).toMatchObject({ ticks: MAX_TICKS, caught: true, score: 0 });
    expect(r.splits).toMatchObject({ end: MAX_TICKS, lossReason: 'caught' });
  });

  it('replays an empty input list as the initial state', () => {
    const b = tinyBuilding();
    const r = replay(b, opts, '');
    expect(r.ticks).toBe(0);
    expect(r.finalHash).toBe(hash(createRun(b, opts)));
  });

  it('throws on malformed inputs', () => {
    expect(() => replay(tinyBuilding(), opts, 'AAA')).toThrow();
  });
});

describe('runScore', () => {
  const at = (status: number, carriedValue: number, clean: boolean): number => {
    const s = createRun(tinyBuilding(), opts);
    s.status = status as typeof s.status;
    s.player.carriedValue = carriedValue;
    s.clean = clean;
    return runScore(s);
  };

  it('applies the clean bonus only to a clean escape', () => {
    expect(at(RunStatus.Escaped, 1250, true)).toBe(1500);
    expect(at(RunStatus.Escaped, 1250, false)).toBe(1250);
    expect(at(RunStatus.Escaped, 401, true)).toBe(481); // 481.2 truncates
  });

  it('keeps 25% when caught and scores 0 for an unfinished run', () => {
    expect(at(RunStatus.Caught, 1250, true)).toBe(312); // 312.5 truncates
    expect(at(RunStatus.Caught, 1250, false)).toBe(312);
    expect(at(RunStatus.Running, 1250, true)).toBe(0);
  });
});
