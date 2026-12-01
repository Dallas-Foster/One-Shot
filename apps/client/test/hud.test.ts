// T12 acceptance: HUD values match getView.
import { describe, expect, it } from 'vitest';
import {
  Gadget,
  HEAT_MAX,
  InteractKind,
  NOISE_RUN_RADIUS_UNITS,
  Tile,
  NOISE_WALK_RADIUS_UNITS,
  createRun,
  getView,
  tileCentre,
  type RunView,
} from '@one-job/sim';
import { rebind } from '../src/game/keys';
import {
  NoiseMeter,
  angleDelta,
  floorName,
  heatLevel,
  hudModel,
  lockHint,
  lockedDoorAt,
  nearVault,
  ringAngle,
} from '../src/ui/hud-model';
import { DEFAULT_KEYS } from '../src/game/keys';
import { arcTransform } from '../src/ui/lock-ring';
import { hudScale } from '../src/ui/hud';
import { building1 } from './helpers';

const b = building1();
const view = (): RunView =>
  getView(createRun(b, { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));
const ui = { gadget: Gadget.None, sneak: false, noise: 0 };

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

  it('shows the vault lock at the door: ring turn, green arc and the keys to press', () => {
    const v = view();
    const atDoor: RunView = {
      ...v,
      player: {
        ...v.player,
        floor: b.vault.floor,
        x: tileCentre(b.vault.doorX),
        y: tileCentre(b.vault.doorY + 1),
      },
      vault: { ...v.vault, ring: 40, spin: -8, arc: 230, halfArc: 16, stage: 1 },
    };
    expect(nearVault(atDoor, b)).toBe(true);
    const m = hudModel(atDoor, b, ui);
    expect(m.vault).toEqual({
      stage: 1,
      state: 'ring',
      angle: 40,
      arc: 230,
      halfArc: 16,
      drill: null,
      hint: 'LEFT CLICK / E: STOP ON GREEN · SHIFT+E: DRILL',
    });
    // Between two views the ring is drawn part way, the short way round.
    const before: RunView = { ...atDoor, vault: { ...atDoor.vault, ring: 48 } };
    expect(hudModel(atDoor, b, ui, before, 0.25).vault?.angle).toBe(46);
    expect(
      hudModel({ ...atDoor, vault: { ...atDoor.vault, lockoutTicks: 10 } }, b, ui).vault?.state,
    ).toBe('locked');
    expect(hudModel(v, b, ui).vault).toBeNull();
    // Drilling shows anywhere, with the time left.
    const drilling = hudModel({ ...v, vault: { ...v.vault, drillTicks: 300 } }, b, ui).vault;
    expect(drilling).toMatchObject({ state: 'drilling', drill: '0:10' });
  });
});

describe('keycard doors', () => {
  it('says which keycard a closed door next to the player needs', () => {
    // Building 1's blue door is at (14, 10) on the ground floor.
    const f = b.floors[0];
    expect(f?.tiles[10 * (f?.width ?? 0) + 14]).toBe(Tile.BlueDoor);
    const v = view();
    const below: RunView = {
      ...v,
      player: { ...v.player, floor: 0, x: tileCentre(14), y: tileCentre(11) },
    };
    expect(lockedDoorAt(below, b)).toBe('blue');
    expect(hudModel(below, b, ui).notice).toBe('BLUE KEYCARD NEEDED');
    const holding = { ...below, player: { ...below.player, keycards: { red: false, blue: true } } };
    expect(lockedDoorAt(holding, b)).toBeNull();
    const opened = { ...below, tileChanges: [{ floor: 0, x: 14, y: 10, tile: Tile.OpenDoor }] };
    expect(lockedDoorAt(opened, b)).toBeNull();
    const away = { ...below, player: { ...below.player, y: tileCentre(13) } };
    expect(hudModel(away, b, ui).notice).toBeNull();
  });
});

describe('vault lock drawing', () => {
  it('turns the short way round between views and snaps on a new ring', () => {
    expect(angleDelta(350, 10)).toBe(20);
    expect(angleDelta(10, 350)).toBe(-20);
    const v = view();
    const at = (ring: number, stage = 0): RunView => ({ ...v, vault: { ...v.vault, ring, stage } });
    expect(ringAngle(at(354), at(0), 0.5)).toBe(357);
    expect(ringAngle(at(6), at(352, 1), 0.5)).toBe(352);
    expect(ringAngle(null, at(30), 0.5)).toBe(30);
  });

  it('names the bound keys in the prompt', () => {
    const keys = rebind(rebind(DEFAULT_KEYS, 'lock', 0, 'KeyF'), 'interact', 0, 'KeyQ');
    expect(lockHint(keys)).toBe('F / Q: STOP ON GREEN · SHIFT+Q: DRILL');
    const none = rebind(DEFAULT_KEYS, 'lock', 0, null);
    expect(lockHint(none)).toBe('E: STOP ON GREEN · SHIFT+E: DRILL');
  });

  it('starts each arc so it is centred on its angle (SVG circles start at 3 o’clock)', () => {
    expect(arcTransform(0, 20)).toBe('rotate(-110)');
    expect(arcTransform(230 + 40, 16)).toBe('rotate(164)');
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
