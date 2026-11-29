import { describe, expect, it } from 'vitest';
import {
  MAX_CATCH_UP_TICKS,
  TICK_MS,
  advanceClock,
  alphaOf,
  startLoop,
  type FrameScheduler,
} from '../src/game/loop';

describe('advanceClock', () => {
  it('runs no tick until a full tick has built up', () => {
    expect(advanceClock(0, TICK_MS * 0.5)).toEqual({ ticks: 0, acc: TICK_MS * 0.5 });
  });

  it('runs whole ticks and keeps the remainder', () => {
    const r = advanceClock(TICK_MS * 0.5, TICK_MS * 2);
    expect(r.ticks).toBe(2);
    expect(r.acc).toBeCloseTo(TICK_MS * 0.5);
  });

  it('runs about 30 ticks per second at 60 fps', () => {
    let acc = 0;
    let ticks = 0;
    for (let i = 0; i < 60; i++) {
      const r = advanceClock(acc, 1000 / 60);
      acc = r.acc;
      ticks += r.ticks;
    }
    expect(ticks).toBeGreaterThanOrEqual(29);
    expect(ticks).toBeLessThanOrEqual(30);
  });

  it('caps catch-up at 8 ticks and drops the backlog after a long stall', () => {
    const r = advanceClock(0, 1000);
    expect(r.ticks).toBe(MAX_CATCH_UP_TICKS);
    expect(r.acc).toBeLessThan(TICK_MS);
    const next = advanceClock(r.acc, 1000 / 60);
    expect(next.ticks).toBeLessThanOrEqual(1);
  });

  it('ignores negative frame times', () => {
    expect(advanceClock(5, -100)).toEqual({ ticks: 0, acc: 5 });
  });
});

describe('alphaOf', () => {
  it('is the fraction of a tick, clamped to [0, 1]', () => {
    expect(alphaOf(0)).toBe(0);
    expect(alphaOf(TICK_MS / 4)).toBeCloseTo(0.25);
    expect(alphaOf(TICK_MS * 3)).toBe(1);
    expect(alphaOf(-1)).toBe(0);
  });
});

/** A scheduler driven by hand: frame(ms) advances time and runs the queued callback. */
function fakeScheduler(): FrameScheduler & { frame(ms: number): void; time: number } {
  let cb: ((now: number) => void) | null = null;
  const s = {
    time: 0,
    request(f: (now: number) => void) {
      cb = f;
      return 1;
    },
    cancel() {
      cb = null;
    },
    now() {
      return s.time;
    },
    frame(ms: number) {
      s.time += ms;
      const f = cb;
      cb = null;
      f?.(s.time);
    },
  };
  return s;
}

describe('startLoop', () => {
  it('ticks at 30 Hz, renders every frame and passes alpha', () => {
    const sched = fakeScheduler();
    let ticks = 0;
    const alphas: number[] = [];
    startLoop({ tick: () => ticks++, render: (a) => alphas.push(a), isPaused: () => false }, sched);
    for (let i = 0; i < 120; i++) sched.frame(1000 / 120);
    expect(ticks).toBeGreaterThanOrEqual(29);
    expect(ticks).toBeLessThanOrEqual(30);
    expect(alphas).toHaveLength(120);
    for (const a of alphas) expect(a).toBeGreaterThanOrEqual(0);
    for (const a of alphas) expect(a).toBeLessThanOrEqual(1);
  });

  it('does not tick while paused but keeps rendering', () => {
    const sched = fakeScheduler();
    let ticks = 0;
    let frames = 0;
    startLoop({ tick: () => ticks++, render: () => frames++, isPaused: () => true }, sched);
    for (let i = 0; i < 30; i++) sched.frame(100);
    expect(ticks).toBe(0);
    expect(frames).toBe(30);
  });

  it('resetClock forgets time spent hidden', () => {
    const sched = fakeScheduler();
    let ticks = 0;
    const loop = startLoop(
      { tick: () => ticks++, render: () => undefined, isPaused: () => false },
      sched,
    );
    sched.time += 5000; // tab hidden: no frames for 5 s
    loop.resetClock();
    sched.frame(TICK_MS + 1); // just over one tick (float rounding makes exactly one land short)
    expect(ticks).toBe(1);
  });

  it('stop cancels further frames', () => {
    const sched = fakeScheduler();
    let frames = 0;
    const loop = startLoop(
      { tick: () => undefined, render: () => frames++, isPaused: () => false },
      sched,
    );
    sched.frame(16);
    loop.stop();
    sched.frame(16);
    expect(frames).toBe(1);
  });
});
