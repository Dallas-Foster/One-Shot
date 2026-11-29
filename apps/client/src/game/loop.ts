// Fixed-step game loop (docs/spec-client.md, Game loop): the sim runs at exactly TICK_HZ with an
// accumulator; rendering runs every animation frame and interpolates with alpha = acc / tick.
import { TICK_HZ } from '@one-job/sim';

export const TICK_MS = 1000 / TICK_HZ;
/** Most ticks run in one frame. A longer stall drops the backlog instead of freezing the tab. */
export const MAX_CATCH_UP_TICKS = 8;

/** Add a frame's time to the accumulator and say how many ticks to run now. */
export function advanceClock(acc: number, dtMs: number): { ticks: number; acc: number } {
  let next = acc + Math.max(0, dtMs);
  let ticks = Math.floor(next / TICK_MS);
  next -= ticks * TICK_MS;
  if (ticks > MAX_CATCH_UP_TICKS) ticks = MAX_CATCH_UP_TICKS; // the leftover backlog is dropped
  return { ticks, acc: next };
}

/** Interpolation factor in [0, 1) for an accumulator value. */
export function alphaOf(acc: number): number {
  return Math.min(Math.max(acc / TICK_MS, 0), 1);
}

export type LoopHooks = {
  /** Run one sim tick. */
  tick(): void;
  /** Draw a frame. alpha interpolates between the last two ticks; dtMs is the real frame time. */
  render(alpha: number, dtMs: number): void;
  /** While true the sim does not advance (pause menu, tab hidden); frames still render. */
  isPaused(): boolean;
};

export type LoopHandle = {
  stop(): void;
  /** Forget elapsed time, e.g. when the tab becomes visible again, so nothing catches up. */
  resetClock(): void;
};

export type FrameScheduler = {
  request(cb: (now: number) => void): number;
  cancel(id: number): void;
  now(): number;
};

const browserScheduler: FrameScheduler = {
  request: (cb) => requestAnimationFrame(cb),
  cancel: (id) => cancelAnimationFrame(id),
  now: () => performance.now(),
};

export function startLoop(hooks: LoopHooks, sched: FrameScheduler = browserScheduler): LoopHandle {
  let acc = 0;
  let last = sched.now();
  let id = 0;
  let running = true;

  const frame = (now: number): void => {
    if (!running) return;
    const dt = now - last;
    last = now;
    if (hooks.isPaused()) {
      acc = 0;
    } else {
      const r = advanceClock(acc, dt);
      acc = r.acc;
      for (let i = 0; i < r.ticks; i++) hooks.tick();
    }
    hooks.render(alphaOf(acc), Math.max(0, dt));
    id = sched.request(frame);
  };
  id = sched.request(frame);

  return {
    stop() {
      running = false;
      sched.cancel(id);
    },
    resetClock() {
      last = sched.now();
      acc = 0;
    },
  };
}
