// Centre overlay for the moment a practice run ends, shown briefly before the Results screen.
// Pausing shows the pause menu instead (ui/screens/pause.ts).
import type { RunView } from '@one-job/sim';
import { resultLines } from './format';

/** Overlay text for the current state, or '' to hide it. */
export function overlayText(v: RunView): string {
  const r = resultLines(v);
  return r === null ? '' : `${r.title}\n${r.detail}`;
}

export type Overlay = { update(v: RunView): void };

export function createOverlay(el: HTMLElement): Overlay {
  let last = '';
  el.textContent = '';
  el.hidden = true;
  return {
    update(v) {
      const text = overlayText(v);
      if (text === last) return;
      el.textContent = last = text;
      el.hidden = text === '';
    },
  };
}
