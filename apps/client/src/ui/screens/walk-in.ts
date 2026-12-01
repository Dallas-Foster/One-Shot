// Walk-in (docs/spec-client.md): pick the entry point, see the equipped mask, then "ONE SHOT.
// Ready?" with a 3-second hold-to-confirm, under the live counter ("18,402 crews have gone in
// this week. #1: $6.02M"). Holding to the end spends the shot (POST /runs/ranked/start).
import type { Building } from '@one-job/sim';
import type { WeekInfo } from '../../app/week-data';
import { formatScore } from '../format';
import { floorName } from '../hud-model';
import { button, chrome, h, mount } from './dom';

export const HOLD_MS = 3_000;

/** 0 → 1 over HOLD_MS of holding. */
export function holdProgress(heldMs: number): number {
  return Math.min(1, Math.max(0, heldMs / HOLD_MS));
}

export type WalkInEntry = { index: number; name: string; floor: string };
export type WalkInModel = { building: string; entries: WalkInEntry[]; mask: string };

/** "paper-bag" → "Paper Bag". */
export function maskName(id: string): string {
  return id
    .split('-')
    .filter((w) => w !== '')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function walkInModel(b: Building, maskId: string): WalkInModel {
  return {
    building: b.name,
    entries: b.entries.map((e, index) => ({ index, name: e.name, floor: floorName(b, e.floor) })),
    mask: maskName(maskId),
  };
}

export function counterText(w: WeekInfo): string {
  const crews = w.crews ?? 0;
  const gone = `${crews.toLocaleString('en-US')} ${crews === 1 ? 'thief has' : 'thieves have'} gone in this week.`;
  return w.topTake === null ? gone : `${gone} #1: ${formatScore(w.topTake)}`;
}

export type WalkInActions = { confirm(entry: number): void; back(): void };

export type WalkInHandle = {
  setCounter(text: string): void;
  /** Show progress or a problem; `locked` keeps the hold disabled (the shot is being spent). */
  setStatus(text: string, opts?: { error?: boolean; locked?: boolean }): void;
  dispose(): void;
};

export function renderWalkIn(
  root: HTMLElement,
  m: WalkInModel,
  counter: string,
  on: WalkInActions,
): WalkInHandle {
  let selected = 0;
  let locked = false;
  const entryButtons = m.entries.map((e) => {
    const b = button(e.name, () => select(e.index), { note: e.floor });
    b.classList.add('entry-pick');
    return b;
  });
  const select = (i: number): void => {
    selected = i;
    entryButtons.forEach((b, j) => {
      b.setAttribute('aria-pressed', String(j === i));
      b.classList.toggle('picked', j === i);
    });
  };
  select(0);

  const counterEl = h('p', 'ticker live-counter', counter);
  const status = h('p', 'form-status', 'Hold to go in. Let go to back out.');
  const hold = h(
    'button',
    'btn btn-primary hold',
    h('span', 'hold-fill'),
    h('span', 'hold-label', 'Hold to go in'),
  );
  hold.type = 'button';

  let started: number | null = null;
  let frame = 0;
  const setProgress = (p: number): void => hold.style.setProperty('--hold', String(p));
  const stop = (): void => {
    started = null;
    cancelAnimationFrame(frame);
    if (!locked) setProgress(0);
  };
  const step = (): void => {
    if (started === null) return;
    const p = holdProgress(performance.now() - started);
    setProgress(p);
    if (p >= 1) {
      started = null;
      locked = true;
      hold.disabled = true;
      entryButtons.forEach((b) => (b.disabled = true));
      on.confirm(selected);
      return;
    }
    frame = requestAnimationFrame(step);
  };
  const start = (): void => {
    if (locked || started !== null) return;
    started = performance.now();
    frame = requestAnimationFrame(step);
  };
  hold.addEventListener('pointerdown', (e) => {
    hold.setPointerCapture(e.pointerId);
    start();
  });
  hold.addEventListener('pointerup', stop);
  hold.addEventListener('pointercancel', stop);
  hold.addEventListener('lostpointercapture', stop);
  hold.addEventListener('keydown', (e) => {
    if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
      e.preventDefault();
      start();
    }
  });
  hold.addEventListener('keyup', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') stop();
  });
  hold.addEventListener('blur', stop);

  mount(
    root,
    'walk-in',
    h('p', 'eyebrow', `Ranked · ${m.building}`),
    h('h3', '', 'Entry point'),
    h('nav', 'menu menu-row entries', ...entryButtons),
    h('p', 'detail', 'Mask: ', h('b', '', m.mask)),
    chrome('h2', 'ONE SHOT. Ready?', 'one-shot'),
    hold,
    status,
    counterEl,
    h('nav', 'menu', button('Back', on.back)),
  );
  hold.focus({ preventScroll: true });

  return {
    setCounter: (text) => (counterEl.textContent = text),
    setStatus(text, o = {}) {
      status.textContent = text;
      status.classList.toggle('error', o.error === true);
      locked = o.locked === true;
      hold.disabled = locked;
      entryButtons.forEach((b) => (b.disabled = locked));
      if (!locked) setProgress(0);
    },
    dispose: stop,
  };
}
