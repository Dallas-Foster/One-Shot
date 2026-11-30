// The Controls section of the profile screen: two slots per action. Click a slot, then press a
// key or mouse button to bind it (a code bound elsewhere moves here); Esc cancels and Delete
// clears the slot. Reset puts every default back. Changes save at once and apply from the next run.
import {
  ACTIONS,
  ACTION_LABELS,
  DEFAULT_KEYS,
  isBindable,
  keyLabel,
  mouseCode,
  rebind,
  type Action,
  type KeyBindings,
} from '../../game/keys';
import { button, h } from './dom';

export type ControlRow = { action: Action; label: string; slots: [string, string] };

/** One row per action with its two slot labels ("—" for an empty slot). */
export function controlRows(keys: KeyBindings): ControlRow[] {
  return ACTIONS.map((action) => {
    const [a, b] = keys[action];
    return {
      action,
      label: ACTION_LABELS[action],
      slots: [a === null ? '—' : keyLabel(a), b === null ? '—' : keyLabel(b)],
    };
  });
}

/** What pressing `code` while a slot is listening does: bind it, clear the slot, or cancel. */
export function captureResult(
  code: string,
): { kind: 'bind'; code: string } | { kind: 'clear' } | { kind: 'cancel' } | { kind: 'ignore' } {
  if (code === 'Escape') return { kind: 'cancel' };
  if (code === 'Delete') return { kind: 'clear' };
  return isBindable(code) ? { kind: 'bind', code } : { kind: 'ignore' };
}

export const LISTENING = 'Press a key…';

export function renderControls(
  initial: KeyBindings,
  change: (keys: KeyBindings) => void,
): HTMLElement {
  let keys = initial;
  let stop: (() => void) | null = null;
  const slotButtons = new Map<string, HTMLButtonElement>();

  const refresh = (): void => {
    for (const row of controlRows(keys)) {
      row.slots.forEach((text, i) => {
        const b = slotButtons.get(`${row.action}:${i}`);
        if (b !== undefined) b.textContent = text;
      });
    }
  };

  const listen = (action: Action, slot: 0 | 1, b: HTMLButtonElement): void => {
    stop?.();
    b.textContent = LISTENING;
    b.dataset.listening = 'true';
    const finish = (code: string | null, apply: boolean): void => {
      stop?.();
      if (apply) {
        keys = rebind(keys, action, slot, code);
        change(keys);
      }
      refresh();
    };
    const onKey = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();
      const r = captureResult(e.code);
      if (r.kind === 'bind') finish(r.code, true);
      else if (r.kind === 'clear') finish(null, true);
      else if (r.kind === 'cancel') finish(null, false);
    };
    const onMouse = (e: MouseEvent): void => {
      e.preventDefault();
      finish(mouseCode(e.button), true);
    };
    const onMenu = (e: Event): void => e.preventDefault();
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onMouse, true);
    window.addEventListener('contextmenu', onMenu, true);
    stop = () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onMouse, true);
      // The right click that bound a slot still raises its context menu after mousedown.
      setTimeout(() => window.removeEventListener('contextmenu', onMenu, true), 0);
      delete b.dataset.listening;
      stop = null;
    };
  };

  const rows = controlRows(keys).map((row) => {
    const slots = ([0, 1] as const).map((i) => {
      const b = button(row.slots[i], () => listen(row.action, i, b));
      b.classList.add('key-slot');
      b.setAttribute('aria-label', `${row.label}, key ${i + 1}`);
      slotButtons.set(`${row.action}:${i}`, b);
      return b;
    });
    return h('div', 'control', h('span', '', row.label), ...slots);
  });
  const reset = button('Reset controls', () => {
    stop?.();
    keys = DEFAULT_KEYS;
    change(keys);
    refresh();
  });

  return h(
    'div',
    'controls',
    h('p', 'detail', 'Click a key to change it. Esc cancels, Delete clears. Esc always pauses.'),
    ...rows,
    reset,
  );
}
