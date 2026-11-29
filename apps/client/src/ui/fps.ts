// Dev-only frame counter: frames per second and draw calls, refreshed twice a second.

const WINDOW_MS = 500;

/** Frames per second over a window of `ms` milliseconds, rounded. */
export function fpsOf(frames: number, ms: number): number {
  return ms > 0 ? Math.round((frames * 1000) / ms) : 0;
}

export type FpsMeter = { frame(dtMs: number, drawCalls: number): void };

export function createFpsMeter(el: HTMLElement): FpsMeter {
  let frames = 0;
  let elapsed = 0;
  el.hidden = false;
  return {
    frame(dtMs, drawCalls) {
      frames++;
      elapsed += dtMs;
      if (elapsed < WINDOW_MS) return;
      el.textContent = `${fpsOf(frames, elapsed)} fps · ${drawCalls} draws`;
      frames = 0;
      elapsed = 0;
    },
  };
}
