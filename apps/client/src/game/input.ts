// Keyboard and mouse to the packed sim Input (docs/spec-client.md, Controls), through the
// player's bindings (game/keys.ts). Mouse buttons count as held codes "Mouse0"–"Mouse4".
// Movement is screen-relative: the camera looks from the south-east (yaw 45°), so screen up is
// sim north-west and every key direction is rotated one step anticlockwise.
// At the vault lock the Vault ring keys (left click by default) press interact too, and a left
// click checks the ring instead of throwing a gadget. The sim still decides every hit.
import { Dir, Gadget, packInput, type DirCode, type Input } from '@one-job/sim';
import {
  ACTIONS,
  DEFAULT_KEYS,
  GADGET_ACTIONS,
  actionHeld,
  actionOf,
  mouseCode,
  type KeyBindings,
} from './keys';

const MAX_TARGET = 255;

/** Screen direction code for (dx, dy) in −1..1, screen down = +dy. Same codes as Dir. */
const SCREEN_DIR: readonly (readonly DirCode[])[] = [
  [Dir.NW, Dir.N, Dir.NE],
  [Dir.W, Dir.None, Dir.E],
  [Dir.SW, Dir.S, Dir.SE],
];

/** Direction on screen from the movement keys held; opposite keys cancel. */
export function screenDir(held: ReadonlySet<string>, keys: KeyBindings = DEFAULT_KEYS): DirCode {
  const on = (a: 'up' | 'down' | 'left' | 'right'): number => (actionHeld(keys, a, held) ? 1 : 0);
  const dx = on('right') - on('left');
  const dy = on('down') - on('up');
  return SCREEN_DIR[dy + 1]?.[dx + 1] ?? Dir.None;
}

/** Rotate a screen direction one step anticlockwise into the sim's grid directions. */
export function toSimDir(d: DirCode): DirCode {
  if (d === Dir.None) return Dir.None;
  return (((d + 6) % 8) + 1) as DirCode;
}

export type InputSnapshot = {
  held: ReadonlySet<string>; // KeyboardEvent.code values held, plus taps since the last tick
  sneak: boolean; // C toggle
  gadget: number; // selected slot, Gadget code
  throwAt: { x: number; y: number } | null; // tile clicked since the last tick
  keys?: KeyBindings; // default DEFAULT_KEYS
  atLock?: boolean; // the vault lock is on screen: the Vault ring keys press interact
};

/** The Input for one tick. A gadget fires only on the tick after a click on a valid tile. */
export function buildInput(s: InputSnapshot): Input {
  const keys = s.keys ?? DEFAULT_KEYS;
  const t = s.throwAt;
  const fire = t !== null && s.gadget !== Gadget.None && inTargetRange(t.x) && inTargetRange(t.y);
  return {
    dir: toSimDir(screenDir(s.held, keys)),
    sneak: s.sneak,
    run: actionHeld(keys, 'run', s.held),
    interact:
      actionHeld(keys, 'interact', s.held) ||
      (s.atLock === true && actionHeld(keys, 'lock', s.held)),
    gadget: fire ? s.gadget : Gadget.None,
    targetX: fire ? t.x : 0,
    targetY: fire ? t.y : 0,
  };
}

function inTargetRange(v: number): boolean {
  return Number.isInteger(v) && v >= 0 && v <= MAX_TARGET;
}

/** Gadget slot after pressing a slot key: the same key again deselects. */
export function selectGadget(current: number, pressed: number): number {
  return current === pressed ? Gadget.None : pressed;
}

export type InputHooks = {
  onPause(): void; // Esc
  onRestart(): void; // R
  onZoom(step: number): void; // wheel: +1 zooms out, −1 zooms in
};

export type InputController = {
  /** The packed input for the next tick; consumes taps and clicks. */
  sample(): number;
  readonly sneak: boolean;
  readonly gadget: number;
  /** Last mouse position in client pixels, or null before the mouse moves over the canvas. */
  readonly mouse: { x: number; y: number } | null;
  /** The tile under the mouse, worked out by the renderer each frame. */
  cursorTile: { x: number; y: number } | null;
  /** The vault lock is on screen (set by the app each frame from the view). */
  atLock: boolean;
  dispose(): void;
};

/** Listen on window for keys and on the canvas for the mouse. `keys` is read on every event. */
export function createInput(
  canvas: HTMLCanvasElement,
  hooks: InputHooks,
  keys: () => KeyBindings = () => DEFAULT_KEYS,
): InputController {
  const held = new Set<string>();
  const taps = new Set<string>(); // pressed since the last sample: a quick tap still counts
  let sneak = false;
  let gadget: number = Gadget.None;
  let throwAt: { x: number; y: number } | null = null;
  let mouse: { x: number; y: number } | null = null;

  /** A key or mouse button went down: toggles and hooks fire here, the rest is read per tick. */
  const press = (code: string): void => {
    held.add(code);
    taps.add(code);
    const action = actionOf(keys(), code);
    const slot = action === null ? -1 : GADGET_ACTIONS.indexOf(action);
    if (slot >= 0) gadget = selectGadget(gadget, slot + 1);
    if (action === 'sneak') sneak = !sneak;
    if (action === 'restart') hooks.onRestart();
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') {
      if (!e.repeat) hooks.onPause();
      return;
    }
    // Bound keys never scroll the page or move focus.
    if (ACTIONS.some((a) => keys()[a].includes(e.code))) e.preventDefault();
    if (e.repeat) return;
    press(e.code);
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    held.delete(e.code);
  };
  const onBlur = (): void => held.clear();
  const onMove = (e: MouseEvent): void => {
    mouse = { x: e.clientX, y: e.clientY };
  };
  const onDown = (e: MouseEvent): void => {
    mouse = { x: e.clientX, y: e.clientY };
    press(mouseCode(e.button));
    if (e.button === 0 && !ctl.atLock && ctl.cursorTile !== null) throwAt = { ...ctl.cursorTile };
  };
  const onUp = (e: MouseEvent): void => {
    held.delete(mouseCode(e.button));
  };
  const onMenu = (e: MouseEvent): void => {
    e.preventDefault(); // right click is a bindable button during a run
  };
  const onLeave = (): void => {
    mouse = null;
  };
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (e.deltaY !== 0) hooks.onZoom(e.deltaY > 0 ? 1 : -1);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('mousedown', onDown);
  window.addEventListener('mouseup', onUp);
  canvas.addEventListener('contextmenu', onMenu);
  canvas.addEventListener('mouseleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  const ctl: InputController = {
    sample() {
      const all = new Set([...held, ...taps]);
      const packed = packInput(
        buildInput({ held: all, sneak, gadget, throwAt, keys: keys(), atLock: ctl.atLock }),
      );
      taps.clear();
      throwAt = null;
      return packed;
    },
    get sneak() {
      return sneak;
    },
    get gadget() {
      return gadget;
    },
    get mouse() {
      return mouse;
    },
    cursorTile: null,
    atLock: false,
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      canvas.removeEventListener('contextmenu', onMenu);
      canvas.removeEventListener('mouseleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
    },
  };
  return ctl;
}
