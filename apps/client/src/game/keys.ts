// Rebindable controls (docs/spec-client.md, Controls): every action has two slots holding a
// KeyboardEvent.code or a mouse button ("Mouse0" = left, "Mouse1" = middle, "Mouse2" = right).
// Esc is fixed (pause). A code belongs to one slot at most: binding it moves it there. Saved with
// the settings (app/storage.ts) and parsed defensively, since storage can be edited by hand.

export const ACTIONS = [
  'up',
  'down',
  'left',
  'right',
  'run',
  'sneak',
  'interact',
  'lock',
  'gadget1',
  'gadget2',
  'gadget3',
  'gadget4',
  'restart',
] as const;
export type Action = (typeof ACTIONS)[number];
export type Binding = readonly [string | null, string | null];
export type KeyBindings = Readonly<Record<Action, Binding>>;

export const DEFAULT_KEYS: KeyBindings = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'],
  sneak: ['KeyC', null],
  interact: ['KeyE', 'Space'],
  lock: ['Mouse0', null],
  gadget1: ['Digit1', null],
  gadget2: ['Digit2', null],
  gadget3: ['Digit3', null],
  gadget4: ['Digit4', null],
  restart: ['KeyR', null],
};

export const ACTION_LABELS: Readonly<Record<Action, string>> = {
  up: 'Move up',
  down: 'Move down',
  left: 'Move left',
  right: 'Move right',
  run: 'Run',
  sneak: 'Sneak (toggle)',
  interact: 'Interact',
  lock: 'Vault ring (Interact works too)',
  gadget1: 'Decoy radio',
  gadget2: 'EMP puck',
  gadget3: 'Smoke',
  gadget4: 'Glass cutter',
  restart: 'Restart (paused)',
};

/** The gadget actions in slot order (Gadget codes 1–4). */
export const GADGET_ACTIONS: readonly Action[] = ['gadget1', 'gadget2', 'gadget3', 'gadget4'];

const BINDABLE =
  /^(Key[A-Z]|Digit\d|Numpad\w+|Arrow(Up|Down|Left|Right)|(Shift|Control|Alt)(Left|Right)|Space|Tab|Enter|Backspace|CapsLock|Backquote|Minus|Equal|Bracket(Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|F([1-9]|1[0-2])|Mouse[0-4])$/;

/** True for a code a player may bind. Esc never is. */
export function isBindable(code: string): boolean {
  return BINDABLE.test(code);
}

/** The code for a mouse button, as stored in bindings. */
export function mouseCode(button: number): string {
  return `Mouse${button}`;
}

/** Every code bound to an action (empty slots left out). */
export function codesFor(keys: KeyBindings, action: Action): string[] {
  return keys[action].filter((c): c is string => c !== null);
}

/** True if any code bound to `action` is in `held`. */
export function actionHeld(keys: KeyBindings, action: Action, held: ReadonlySet<string>): boolean {
  return keys[action].some((c) => c !== null && held.has(c));
}

/** The action a code is bound to, or null. */
export function actionOf(keys: KeyBindings, code: string): Action | null {
  return ACTIONS.find((a) => keys[a].includes(code)) ?? null;
}

/** Bind a slot to a code (or clear it with null). The code leaves any other slot it was in. */
export function rebind(
  keys: KeyBindings,
  action: Action,
  slot: 0 | 1,
  code: string | null,
): KeyBindings {
  if (code !== null && !isBindable(code)) return keys;
  const out = {} as Record<Action, Binding>;
  for (const a of ACTIONS) {
    const [p, s] = keys[a];
    out[a] = [p === code ? null : p, s === code ? null : s];
  }
  const cur = out[action];
  out[action] = slot === 0 ? [code, cur[1]] : [cur[0], code];
  return out;
}

/** Bindings from stored JSON: bad or missing actions get their defaults, duplicates are dropped. */
export function parseKeys(raw: unknown): KeyBindings {
  const rec = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const seen = new Set<string>();
  const out = {} as Record<Action, Binding>;
  for (const a of ACTIONS) {
    const v = rec[a];
    const valid =
      Array.isArray(v) &&
      v.length === 2 &&
      v.every((c) => c === null || (typeof c === 'string' && isBindable(c)));
    const pair = (valid ? v : DEFAULT_KEYS[a]) as (string | null)[];
    const slot = (c: string | null | undefined): string | null => {
      if (c === null || c === undefined || seen.has(c)) return null;
      seen.add(c);
      return c;
    };
    out[a] = [slot(pair[0]), slot(pair[1])];
  }
  return out;
}

const NAMES: Readonly<Record<string, string>> = {
  Mouse0: 'Left click',
  Mouse1: 'Middle click',
  Mouse2: 'Right click',
  Mouse3: 'Mouse 4',
  Mouse4: 'Mouse 5',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ShiftLeft: 'Shift',
  ShiftRight: 'R-Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'R-Ctrl',
  AltLeft: 'Alt',
  AltRight: 'R-Alt',
  CapsLock: 'Caps',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
};

/** Short name for a code: "E", "1", "Space", "Left click", "↑", "Num 4". */
export function keyLabel(code: string): string {
  const named = NAMES[code];
  if (named !== undefined) return named;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

/** The keys for an action as the HUD and hints show them: "E / Space", or "—" when unbound. */
export function bindingText(keys: KeyBindings, action: Action): string {
  const codes = codesFor(keys, action);
  return codes.length === 0 ? '—' : codes.map(keyLabel).join(' / ');
}

/** The first key for an action, for short prompts ("Hold E"). */
export function primaryLabel(keys: KeyBindings, action: Action): string {
  const c = codesFor(keys, action)[0];
  return c === undefined ? '—' : keyLabel(c);
}
