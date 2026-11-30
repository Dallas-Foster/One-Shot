import { describe, expect, it } from 'vitest';
import { Dir, Gadget, packInput, unpackInput } from '@one-job/sim';
import {
  buildInput,
  screenDir,
  selectGadget,
  toSimDir,
  type InputSnapshot,
} from '../src/game/input';
import { DEFAULT_KEYS, rebind } from '../src/game/keys';

const keys = (...codes: string[]): Set<string> => new Set(codes);
const snap = (over: Partial<InputSnapshot> = {}): InputSnapshot => ({
  held: keys(),
  sneak: false,
  gadget: Gadget.None,
  throwAt: null,
  ...over,
});

describe('screenDir', () => {
  it('reads WASD and arrows the same way', () => {
    expect(screenDir(keys('KeyW'))).toBe(Dir.N);
    expect(screenDir(keys('ArrowUp'))).toBe(Dir.N);
    expect(screenDir(keys('KeyD', 'ArrowDown'))).toBe(Dir.SE);
    expect(screenDir(keys('KeyA', 'KeyW'))).toBe(Dir.NW);
    expect(screenDir(keys())).toBe(Dir.None);
  });

  it('cancels opposite keys', () => {
    expect(screenDir(keys('KeyW', 'KeyS'))).toBe(Dir.None);
    expect(screenDir(keys('KeyA', 'ArrowRight', 'KeyW'))).toBe(Dir.N);
  });
});

describe('rebound controls', () => {
  it('moves, runs and interacts with whatever the player bound', () => {
    let k = rebind(DEFAULT_KEYS, 'up', 0, 'KeyI');
    k = rebind(k, 'run', 0, 'Mouse2');
    k = rebind(k, 'interact', 0, 'KeyF');
    expect(screenDir(keys('KeyI'), k)).toBe(Dir.N);
    expect(screenDir(keys('KeyW'), k)).toBe(Dir.None); // W left the up slot
    const i = buildInput(snap({ held: keys('Mouse2', 'KeyF'), keys: k }));
    expect(i).toMatchObject({ run: true, interact: true });
    expect(buildInput(snap({ held: keys('KeyE'), keys: k })).interact).toBe(false);
  });

  it('a left click presses interact only at the vault lock', () => {
    expect(buildInput(snap({ held: keys('Mouse0') })).interact).toBe(false);
    expect(buildInput(snap({ held: keys('Mouse0'), atLock: true })).interact).toBe(true);
    const f = rebind(DEFAULT_KEYS, 'lock', 0, 'KeyF');
    expect(buildInput(snap({ held: keys('KeyF'), keys: f, atLock: true })).interact).toBe(true);
    expect(buildInput(snap({ held: keys('Mouse0'), keys: f, atLock: true })).interact).toBe(false);
  });
});

describe('toSimDir', () => {
  it('rotates screen directions one step anticlockwise for the 45° camera', () => {
    expect(toSimDir(Dir.N)).toBe(Dir.NW); // screen up = sim north-west
    expect(toSimDir(Dir.NE)).toBe(Dir.N);
    expect(toSimDir(Dir.E)).toBe(Dir.NE);
    expect(toSimDir(Dir.SE)).toBe(Dir.E);
    expect(toSimDir(Dir.S)).toBe(Dir.SE);
    expect(toSimDir(Dir.SW)).toBe(Dir.S);
    expect(toSimDir(Dir.W)).toBe(Dir.SW);
    expect(toSimDir(Dir.NW)).toBe(Dir.W);
    expect(toSimDir(Dir.None)).toBe(Dir.None);
  });
});

describe('buildInput', () => {
  it('maps run, sneak and interact', () => {
    const i = buildInput(snap({ held: keys('ShiftLeft', 'KeyE'), sneak: true }));
    expect(i).toMatchObject({ run: true, sneak: true, interact: true, dir: Dir.None });
    expect(buildInput(snap({ held: keys('Space') })).interact).toBe(true);
  });

  it('Shift+E at the vault door is run + interact (the drill)', () => {
    const i = buildInput(snap({ held: keys('ShiftRight', 'KeyE') }));
    expect(i.run && i.interact).toBe(true);
  });

  it('fires the selected gadget at the clicked tile', () => {
    const i = buildInput(snap({ gadget: Gadget.Smoke, throwAt: { x: 12, y: 7 } }));
    expect(i).toMatchObject({ gadget: Gadget.Smoke, targetX: 12, targetY: 7 });
  });

  it('does not fire without a gadget, a click, or with an off-grid tile', () => {
    expect(buildInput(snap({ throwAt: { x: 1, y: 1 } })).gadget).toBe(Gadget.None);
    expect(buildInput(snap({ gadget: Gadget.Decoy })).gadget).toBe(Gadget.None);
    const off = buildInput(snap({ gadget: Gadget.Decoy, throwAt: { x: -1, y: 3 } }));
    expect(off).toMatchObject({ gadget: Gadget.None, targetX: 0, targetY: 0 });
    expect(buildInput(snap({ gadget: Gadget.Emp, throwAt: { x: 256, y: 0 } })).gadget).toBe(0);
  });

  it('always packs to a valid input that round-trips', () => {
    const i = buildInput(
      snap({
        held: keys('KeyW', 'KeyD', 'ShiftLeft'),
        gadget: Gadget.Emp,
        throwAt: { x: 3, y: 9 },
      }),
    );
    expect(unpackInput(packInput(i))).toEqual(i);
  });
});

describe('selectGadget', () => {
  it('selects a slot and deselects on a second press', () => {
    expect(selectGadget(Gadget.None, Gadget.Decoy)).toBe(Gadget.Decoy);
    expect(selectGadget(Gadget.Decoy, Gadget.Emp)).toBe(Gadget.Emp);
    expect(selectGadget(Gadget.Emp, Gadget.Emp)).toBe(Gadget.None);
  });
});
