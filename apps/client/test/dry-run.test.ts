import { describe, expect, it } from 'vitest';
import { RunStatus, encodeInputs, hash, packInput, replay, type Input } from '@one-job/sim';
import { createDryRun, dryRunScore, isOver, tickDryRun } from '../src/game/dry-run';
import { buildInput } from '../src/game/input';
import { building1 } from './helpers';

const OPTS = { seed: 7, entry: 0, unlockedFloors: 3 };
const held = (...codes: string[]): number =>
  packInput(buildInput({ held: new Set(codes), sneak: false, gadget: 0, throwAt: null }));

describe('dry run session', () => {
  it('starts in dry mode with matching prev and cur views', () => {
    const r = createDryRun(building1(), OPTS);
    expect(r.opts.mode).toBe('dry');
    expect(r.cur.tick).toBe(0);
    expect(r.prev).toBe(r.cur);
    expect(isOver(r)).toBe(false);
    expect(dryRunScore(r)).toBe(0);
  });

  it('records each input and moves cur to prev every tick', () => {
    const r = createDryRun(building1(), OPTS);
    const input = held('KeyW', 'KeyD');
    tickDryRun(r, input);
    const first = r.cur;
    tickDryRun(r, input);
    expect(r.inputs).toEqual([input, input]);
    expect(r.prev).toBe(first);
    expect(r.cur.tick).toBe(2);
  });

  it('W+D (screen up-right) walks sim north from the front door', () => {
    const r = createDryRun(building1(), OPTS);
    const start = r.cur.player;
    for (let i = 0; i < 20; i++) tickDryRun(r, held('KeyW', 'KeyD'));
    expect(r.cur.player.y).toBeLessThan(start.y);
    expect(r.cur.player.x).toBe(start.x);
  });

  it('the recorded inputs replay to the same final hash (what the server will check)', () => {
    const b = building1();
    const r = createDryRun(b, OPTS);
    const script = [held('KeyW', 'KeyD'), held('KeyW'), held('ShiftLeft', 'KeyA'), held()];
    for (let i = 0; i < 400; i++) tickDryRun(r, script[Math.trunc(i / 25) % script.length] ?? 0);
    const result = replay(b, r.opts, encodeInputs(r.inputs));
    expect(result.finalHash).toBe(hash(r.state));
    expect(result.ticks).toBe(r.state.tick);
  });

  it('ignores ticks after the run has ended', () => {
    const r = createDryRun(building1(), OPTS);
    tickDryRun(r, 0);
    r.state.status = RunStatus.Caught;
    const view = r.cur;
    expect(tickDryRun(r, packInput(blank()))).toEqual([]);
    expect(r.inputs).toHaveLength(1);
    expect(r.cur).toBe(view);
    expect(isOver(r)).toBe(true);
  });
});

function blank(): Input {
  return buildInput({ held: new Set(), sneak: false, gadget: 0, throwAt: null });
}
