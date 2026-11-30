// Rebindable controls (game/keys.ts) and the Controls section's pure helpers.
import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  DEFAULT_KEYS,
  actionOf,
  bindingText,
  isBindable,
  keyLabel,
  parseKeys,
  rebind,
} from '../src/game/keys';
import { captureResult, controlRows } from '../src/ui/screens/controls';

describe('key bindings', () => {
  it('give every action two slots and use each code once', () => {
    const codes = ACTIONS.flatMap((a) => DEFAULT_KEYS[a]).filter((c) => c !== null);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.every(isBindable)).toBe(true);
    expect(DEFAULT_KEYS.lock).toEqual(['Mouse0', null]);
  });

  it('never bind Esc, Delete or unknown codes', () => {
    expect(isBindable('Escape')).toBe(false);
    expect(isBindable('Delete')).toBe(false);
    expect(isBindable('MediaPlayPause')).toBe(false);
    expect(isBindable('Mouse2')).toBe(true);
    expect(rebind(DEFAULT_KEYS, 'up', 0, 'Escape')).toBe(DEFAULT_KEYS);
  });

  it('move a code to its new slot, clearing where it was', () => {
    const k = rebind(DEFAULT_KEYS, 'sneak', 1, 'KeyE');
    expect(k.sneak).toEqual(['KeyC', 'KeyE']);
    expect(k.interact).toEqual([null, 'Space']);
    expect(actionOf(k, 'KeyE')).toBe('sneak');
    expect(rebind(k, 'sneak', 1, null).sneak).toEqual(['KeyC', null]);
    expect(DEFAULT_KEYS.interact).toEqual(['KeyE', 'Space']); // not mutated
  });

  it('parse stored bindings defensively', () => {
    expect(parseKeys(undefined)).toEqual(DEFAULT_KEYS);
    expect(parseKeys('junk')).toEqual(DEFAULT_KEYS);
    const k = parseKeys({ up: ['KeyI', null], down: ['Escape', null], run: [1, 2] });
    expect(k.up).toEqual(['KeyI', null]);
    expect(k.down).toEqual(DEFAULT_KEYS.down);
    expect(k.run).toEqual(DEFAULT_KEYS.run);
    // A code claimed twice keeps its first action (in ACTIONS order).
    expect(parseKeys({ up: ['KeyE', null] }).interact).toEqual([null, 'Space']);
  });

  it('name keys and mouse buttons for prompts', () => {
    expect(
      ['KeyE', 'Digit3', 'Space', 'Mouse0', 'ArrowLeft', 'Numpad4', 'ShiftLeft'].map(keyLabel),
    ).toEqual(['E', '3', 'Space', 'Left click', '←', 'Num 4', 'Shift']);
    expect(bindingText(DEFAULT_KEYS, 'interact')).toBe('E / Space');
    expect(bindingText(rebind(DEFAULT_KEYS, 'restart', 0, null), 'restart')).toBe('—');
  });
});

describe('controls section', () => {
  it('lists every action with its two slots', () => {
    const rows = controlRows(DEFAULT_KEYS);
    expect(rows).toHaveLength(ACTIONS.length);
    expect(rows.find((r) => r.action === 'lock')).toEqual({
      action: 'lock',
      label: 'Vault ring (Interact works too)',
      slots: ['Left click', '—'],
    });
  });

  it('binds a pressed key, clears on Delete, cancels on Esc', () => {
    expect(captureResult('KeyQ')).toEqual({ kind: 'bind', code: 'KeyQ' });
    expect(captureResult('Delete')).toEqual({ kind: 'clear' });
    expect(captureResult('Escape')).toEqual({ kind: 'cancel' });
    expect(captureResult('MediaPlayPause')).toEqual({ kind: 'ignore' });
  });
});
