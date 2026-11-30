// Centre overlay for pause and the end of a dry run (T13 replaces the result with the Results screen).
import type { RunView } from '@one-job/sim';
import { resultLines } from './format';

/** Overlay text for the current state, or '' to hide it. */
export function overlayText(v: RunView, paused: boolean): string {
  const r = resultLines(v);
  if (r !== null) return `${r.title}\n${r.detail}\n\nR: new dry run`;
  return paused ? 'PAUSED\n\nEsc: resume · R: restart' : '';
}

export type Overlay = { update(v: RunView, paused: boolean): void };

export function createOverlay(el: HTMLElement): Overlay {
  let last = '';
  return {
    update(v, paused) {
      const text = overlayText(v, paused);
      if (text === last) return;
      el.textContent = last = text;
      el.hidden = text === '';
    },
  };
}
