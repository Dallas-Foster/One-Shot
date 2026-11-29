import { describe, expect, it } from 'vitest';
import { Gadget, RunStatus, createRun, getView, type RunView } from '@one-job/sim';
import { lerpAngleDeg, lerpPose } from '../src/game/interp';
import { formatClock, formatMoney, hudLines, resultLines } from '../src/ui/debug-hud';
import { fpsOf } from '../src/ui/fps';
import { building1 } from './helpers';

const baseView = (): RunView => {
  const b = building1();
  return getView(createRun(b, { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));
};

describe('interpolation', () => {
  it('lerps angles the short way round', () => {
    expect(lerpAngleDeg(350, 10, 0.5)).toBeCloseTo(0);
    expect(lerpAngleDeg(10, 350, 0.5)).toBeCloseTo(0);
    expect(lerpAngleDeg(0, 90, 0.5)).toBeCloseTo(45);
    expect(lerpAngleDeg(90, 270, 1)).toBeCloseTo(270);
  });

  it('lerps positions on the same floor and snaps across floors', () => {
    const a = { floor: 0, x: 1000, y: 2000, facing: 0 };
    expect(lerpPose(a, { ...a, x: 2000 }, 0.25)).toMatchObject({ x: 1250, y: 2000 });
    expect(lerpPose(a, { ...a, floor: 1, x: 5000 }, 0.25)).toMatchObject({ floor: 1, x: 5000 });
    expect(lerpPose(undefined, a, 0.5)).toEqual(a);
  });
});

describe('debug HUD', () => {
  it('formats money in thousands and clocks in m:ss', () => {
    expect(formatMoney(0)).toBe('$0K');
    expect(formatMoney(850)).toBe('$850K');
    expect(formatMoney(4180)).toBe('$4.18M');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(1)).toBe('0:01');
    expect(formatClock(30 * 75)).toBe('1:15');
  });

  it('shows heat, bags, selected gadget and the police clock once it starts', () => {
    const v = baseView();
    const b = building1();
    const lines = hudLines(v, b, { gadget: Gadget.Emp, sneak: true });
    expect(lines[0]).toContain('Heat 0');
    expect(lines[0]).toContain('SNEAK');
    expect(lines[0]).not.toContain('POLICE');
    expect(lines[1]).toContain('[2 EMP');
    const later = hudLines({ ...v, policeClock: 900 }, b, { gadget: 0, sneak: false });
    expect(later[0]).toContain('POLICE 0:30');
  });

  it('shows the vault dial on the vault floor', () => {
    const v = baseView();
    const b = building1();
    const onVault = { ...v, player: { ...v.player, floor: b.vault.floor } };
    const line = hudLines(onVault, b, { gadget: 0, sneak: false }).find((l) =>
      l.startsWith('Vault'),
    );
    expect(line).toBe(`Vault: dial 00 · 0/3 · next ${b.vault.code[0]}`);
  });

  it('has a result only once the run ends', () => {
    const v = baseView();
    expect(resultLines(v)).toBeNull();
    const won = {
      ...v,
      status: RunStatus.Escaped,
      clean: false,
      player: { ...v.player, carriedValue: 2000 },
    };
    expect(resultLines(won)).toEqual({ title: 'ESCAPED', detail: '$2.00M in 0:00' });
    expect(resultLines({ ...v, status: RunStatus.Caught })?.title).toBe('CAUGHT');
  });

  it('fpsOf counts frames per second', () => {
    expect(fpsOf(30, 500)).toBe(60);
    expect(fpsOf(10, 0)).toBe(0);
  });
});
