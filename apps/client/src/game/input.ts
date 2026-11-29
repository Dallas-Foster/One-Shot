// Keyboard and mouse to the packed sim Input (docs/spec-client.md, Controls).
// Movement is screen-relative: the camera looks from the south-east (yaw 45°), so screen up is
// sim north-west and every key direction is rotated one step anticlockwise.
import { Dir, Gadget, packInput, type DirCode, type Input } from '@one-job/sim';

const UP = ['KeyW', 'ArrowUp'];
const DOWN = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const RUN = ['ShiftLeft', 'ShiftRight'];
const INTERACT = ['KeyE', 'Space'];
const GADGET_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
const MAX_TARGET = 255;

/** Screen direction code for (dx, dy) in −1..1, screen down = +dy. Same codes as Dir. */
const SCREEN_DIR: readonly (readonly DirCode[])[] = [
  [Dir.NW, Dir.N, Dir.NE],
  [Dir.W, Dir.None, Dir.E],
  [Dir.SW, Dir.S, Dir.SE],
];

/** Direction on screen from the arrow/WASD keys held; opposite keys cancel. */
export function screenDir(held: ReadonlySet<string>): DirCode {
  const any = (codes: readonly string[]): boolean => codes.some((c) => held.has(c));
  const dx = (any(RIGHT) ? 1 : 0) - (any(LEFT) ? 1 : 0);
  const dy = (any(DOWN) ? 1 : 0) - (any(UP) ? 1 : 0);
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
};

/** The Input for one tick. A gadget fires only on the tick after a click on a valid tile. */
export function buildInput(s: InputSnapshot): Input {
  const t = s.throwAt;
  const fire = t !== null && s.gadget !== Gadget.None && inTargetRange(t.x) && inTargetRange(t.y);
  return {
    dir: toSimDir(screenDir(s.held)),
    sneak: s.sneak,
    run: RUN.some((c) => s.held.has(c)),
    interact: INTERACT.some((c) => s.held.has(c)),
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
  dispose(): void;
};

/** Listen on window for keys and on the canvas for the mouse. */
export function createInput(canvas: HTMLCanvasElement, hooks: InputHooks): InputController {
  const held = new Set<string>();
  const taps = new Set<string>(); // pressed since the last sample: a quick tap still counts
  let sneak = false;
  let gadget: number = Gadget.None;
  let throwAt: { x: number; y: number } | null = null;
  let mouse: { x: number; y: number } | null = null;

  const blocked = new Set([...UP, ...DOWN, ...LEFT, ...RIGHT, 'Space']);
  const onKeyDown = (e: KeyboardEvent): void => {
    if (blocked.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    taps.add(e.code);
    const slot = GADGET_KEYS.indexOf(e.code);
    if (slot >= 0) gadget = selectGadget(gadget, slot + 1);
    if (e.code === 'KeyC') sneak = !sneak;
    if (e.code === 'Escape') hooks.onPause();
    if (e.code === 'KeyR') hooks.onRestart();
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
    if (e.button === 0 && ctl.cursorTile !== null) throwAt = { ...ctl.cursorTile };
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
  canvas.addEventListener('mouseleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  const ctl: InputController = {
    sample() {
      const all = new Set([...held, ...taps]);
      const packed = packInput(buildInput({ held: all, sneak, gadget, throwAt }));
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
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('mousedown', onDown);
      canvas.removeEventListener('mouseleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
    },
  };
  return ctl;
}
