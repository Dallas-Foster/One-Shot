// T12 acceptance: HUD values match getView.
import { describe, expect, it } from 'vitest';
import {
  Gadget,
  HEAT_MAX,
  InteractKind,
  NOISE_RUN_RADIUS_UNITS,
  NOISE_WALK_RADIUS_UNITS,
  createRun,
  getView,
  tileCentre,
  type RunView,
} from '@one-job/sim';
import { NoiseMeter, floorName, heatLevel, hudModel, nearVault } from '../src/ui/hud-model';
import { hudScale } from '../src/ui/hud';
import { building1 } from './helpers';

const b = building1();
const view = (): RunView =>
  getView(createRun(b, { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));
const ui = { gadget: Gadget.None, sneak: false, noise: 0, revealCode: false };

describe('hudModel', () => {
  it('mirrors heat, clean, bags, value, keycards and charges from the view', () => {
    const v = view();
    const m = hudModel(
      {
        ...v,
        heat: 40,
        clean: false,
        lootTaken: v.lootTaken.map((_, i) => i < 2),
        player: {
          ...v.player,
          carriedValue: 650,
          keycards: { red: true, blue: false },
          charges: [0, 2, 0, 1, 2],
        },
      },
      b,
      { ...ui, gadget: Gadget.Smoke },
    );
    expect(m.heat).toBe(40);
    expect(m.heatPct).toBe(Math.round((40 / HEAT_MAX) * 100));
    expect(m.clean).toBe(false);
    expect(m.bags).toBe(2);
    expect(m.value).toBe('$650K');
    expect(m.keycards).toEqual({ red: true, blue: false });
    expect(m.gadgets.map((g) => [g.name, g.charges, g.selected])).toEqual([
      ['Decoy', 2, false],
      ['EMP', 0, false],
      ['Smoke', 1, true],
      ['Cutter', 2, false],
    ]);
  });

  it('shows the police clock only once it has started, urgent in the last ten seconds', () => {
    const v = view();
    expect(hudModel(v, b, ui).police).toBeNull();
    expect(hudModel({ ...v, policeClock: 900 }, b, ui).police).toEqual({
      clock: '0:30',
      urgent: false,
    });
    expect(hudModel({ ...v, policeClock: 150 }, b, ui).police?.urgent).toBe(true);
  });

  it('names floors and marks the vault floor', () => {
    expect(floorName(b, 0)).toBe('Ground floor');
    expect(floorName(b, b.vault.floor)).toContain('Vault');
    expect(hudModel(view(), b, ui).floor).toBe('Ground floor');
  });

  it('bands heat for the bar colour', () => {
    expect(heatLevel(0)).toBe('low');
    expect(heatLevel(50)).toBe('mid');
    expect(heatLevel(80)).toBe('high');
  });

  it('shows hold-to-interact progress', () => {
    const v = view();
    const m = hudModel(
      {
        ...v,
        player: { ...v.player, interact: { kind: InteractKind.Loot, progress: 5, total: 15 } },
      },
      b,
      ui,
    );
    expect(m.prompt?.label).toBe('Bagging loot');
    expect(m.prompt?.progress).toBeCloseTo(1 / 3);
    expect(hudModel(v, b, ui).prompt).toBeNull();
  });

  it('shows the vault dial at the door, the code only when revealed', () => {
    const v = view();
    const atDoor: RunView = {
      ...v,
      player: {
        ...v.player,
        floor: b.vault.floor,
        x: tileCentre(b.vault.doorX),
        y: tileCentre(b.vault.doorY + 1),
      },
      vault: { ...v.vault, dial: 7, stage: 1 },
    };
    expect(nearVault(atDoor, b)).toBe(true);
    const m = hudModel(atDoor, b, ui);
    expect(m.vault).toEqual({ dial: '07', stage: 1, state: 'dial', drill: null, next: null });
    expect(hudModel(atDoor, b, { ...ui, revealCode: true }).vault?.next).toBe(b.vault.code[1]);
    expect(
      hudModel({ ...atDoor, vault: { ...atDoor.vault, lockoutTicks: 10 } }, b, ui).vault?.state,
    ).toBe('locked');
    expect(hudModel(v, b, ui).vault).toBeNull();
    // Drilling shows anywhere, with the time left.
    const drilling = hudModel({ ...v, vault: { ...v.vault, drillTicks: 300 } }, b, ui).vault;
    expect(drilling).toMatchObject({ state: 'drilling', drill: '0:10' });
  });
});

describe('NoiseMeter', () => {
  it('rises with noises the player makes and fades back to zero', () => {
    const v = view();
    const meter = new NoiseMeter();
    const at = { floor: v.player.floor, x: v.player.x, y: v.player.y };
    meter.onEvents([{ type: 'noise', ...at, radius: NOISE_WALK_RADIUS_UNITS }], v);
    expect(meter.level).toBeCloseTo(NOISE_WALK_RADIUS_UNITS / NOISE_RUN_RADIUS_UNITS);
    meter.onEvents([{ type: 'noise', ...at, radius: NOISE_RUN_RADIUS_UNITS }], v);
    expect(meter.level).toBe(1);
    meter.tick(5000);
    expect(meter.level).toBe(0);
  });

  it('ignores noises far away (a decoy across the floor)', () => {
    const v = view();
    const meter = new NoiseMeter();
    meter.onEvents(
      [{ type: 'noise', floor: v.player.floor, x: v.player.x + 8000, y: v.player.y, radius: 6000 }],
      v,
    );
    expect(meter.level).toBe(0);
  });
});

describe('hudScale', () => {
  it('uses whole CSS pixels per HUD pixel', () => {
    expect(hudScale(480)).toBe(1);
    expect(hudScale(720)).toBe(2);
    expect(hudScale(1080)).toBe(3);
    expect(hudScale(200)).toBe(1);
  });
});
