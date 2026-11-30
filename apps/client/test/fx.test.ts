// Effects: cones clipped by walls and coloured by guard state, icons, noise rings, smoke, EMP and
// the alarm wash.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  Gadget,
  GuardMode,
  NOISE_DRILL_RADIUS_UNITS,
  NOISE_RUN_RADIUS_UNITS,
  SMOKE_TICKS,
  Tile,
  createRun,
  getView,
  type RunView,
} from '@one-job/sim';
import {
  ALARM_RAMP_SECONDS,
  ALARM_RED,
  AlarmWash,
  STROBE_LOW,
  alarmMix,
  strobe,
} from '../src/render/alarm';
import { coneOutline, sightBlocker } from '../src/render/cone-geometry';
import { CONE_COLORS, ConeFan } from '../src/render/fx-cones';
import { noiseColor } from '../src/render/fx-pulses';
import { ICONS, iconPixels, puffPixels } from '../src/render/fx-textures';
import {
  HINT_OPACITY,
  HINT_RANGE_SHARE,
  cameraConeLook,
  createFx,
  iconFor,
  smokeOpacity,
} from '../src/render/fx';
import { building1 } from './helpers';

const b = building1();
const view = (): RunView =>
  getView(createRun(b, { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));
const lights = (): { ambient: THREE.AmbientLight; sun: THREE.DirectionalLight } => ({
  ambient: new THREE.AmbientLight(0xffffff, 1),
  sun: new THREE.DirectionalLight(0xffffff, 2),
});

describe('cone geometry', () => {
  const open = (): boolean => false;

  it('reaches full range in the open, spread over the cone', () => {
    const pts = coneOutline(5.5, 5.5, 0, 6, 45, 5, open);
    expect(pts).toHaveLength(10);
    expect(Math.hypot((pts[4] ?? 0) - 5.5, (pts[5] ?? 0) - 5.5)).toBeCloseTo(6); // middle ray
    expect(pts[5]).toBeCloseTo(5.5); // facing 0 = +x, so y stays put
    expect(pts[1]).toBeLessThan(5.5); // first ray at −45° (towards −y)
  });

  it('stops at a wall', () => {
    const wallAtX8 = (tx: number): boolean => tx === 8;
    const pts = coneOutline(5.5, 5.5, 0, 6, 10, 3, wallAtX8);
    expect(pts[2]).toBeLessThanOrEqual(8);
    expect(pts[2]).toBeGreaterThan(7.8);
  });

  it('a viewer inside smoke sees nothing', () => {
    const pts = coneOutline(5.5, 5.5, 0, 6, 45, 3, () => true);
    expect(pts.every((v) => v === 5.5)).toBe(true);
  });

  it('blocks on walls and closed doors, smoke, and the map edge, not glass or floor', () => {
    const tiles = [
      Tile.Floor,
      Tile.Wall,
      Tile.Glass,
      Tile.Door,
      Tile.OpenDoor,
      Tile.Floor,
      Tile.Floor,
      Tile.Floor,
    ];
    const blocked = sightBlocker(tiles, 8, 1, [{ floor: 0, x: 7, y: 0, ticks: 10 }], 0); // smoke covers x 6–8
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((x) => blocked(x, 0))).toEqual([
      false,
      true,
      false,
      true,
      false,
      false,
      true,
      true,
    ]);
    expect(blocked(-1, 0)).toBe(true);
  });

  it('a fan mesh lays out along the outline', () => {
    const fan = new ConeFan(0xffffff);
    fan.set(0, 5500, 5500, 0, 6000, 45, open);
    expect(fan.reach()).toBeCloseTo(6);
    fan.dispose();
  });
});

describe('alarm', () => {
  it('ramps to red over the ramp time and strobes at 1 Hz', () => {
    expect(alarmMix(0)).toBe(0);
    expect(alarmMix(ALARM_RAMP_SECONDS / 2)).toBeCloseTo(0.5);
    expect(alarmMix(ALARM_RAMP_SECONDS * 2)).toBe(1);
    expect(strobe(0.1)).toBe(1);
    expect(strobe(0.6)).toBe(STROBE_LOW);
    expect(strobe(1.1)).toBe(1);
  });

  it('recolours the lights only once the vault is open, and resets', () => {
    const l = lights();
    const wash = new AlarmWash(l);
    wash.update(false, 1000);
    expect(l.ambient.color.getHex()).toBe(0xffffff);
    wash.update(true, 0);
    wash.update(true, ALARM_RAMP_SECONDS * 1000 + 100); // into the bright half of a strobe cycle
    const red = new THREE.Color(ALARM_RED);
    expect(l.ambient.color.r).toBeCloseTo(1);
    expect(l.ambient.color.g).toBeLessThan(0.4);
    expect(l.ambient.color.g).toBeGreaterThanOrEqual(red.g);
    wash.reset();
    expect(l.ambient.color.getHex()).toBe(0xffffff);
    expect(l.sun.intensity).toBe(2);
  });
});

describe('effect helpers', () => {
  it('icons: "!" when alert, "?" when suspicious, investigating or searching', () => {
    expect(iconFor(GuardMode.Patrol)).toBeNull();
    expect(iconFor(GuardMode.Suspicious)).toBe('?');
    expect(iconFor(GuardMode.Investigate)).toBe('?');
    expect(iconFor(GuardMode.Search)).toBe('?');
    expect(iconFor(GuardMode.Alert)).toBe('!');
  });

  it('cone colours follow the spec: yellow patrol, orange suspicious, red alert', () => {
    expect(CONE_COLORS[GuardMode.Patrol]).toBe(0xffd84a);
    expect(CONE_COLORS[GuardMode.Suspicious]).toBe(0xff9a2a);
    expect(CONE_COLORS[GuardMode.Alert]).toBe(0xff2a22);
  });

  it('noise rings are coloured by loudness', () => {
    expect(noiseColor(1500)).not.toBe(noiseColor(NOISE_RUN_RADIUS_UNITS));
    expect(noiseColor(NOISE_DRILL_RADIUS_UNITS)).toBe(0xff3a2a);
  });

  it('smoke fades over its last second', () => {
    expect(smokeOpacity(SMOKE_TICKS)).toBeCloseTo(0.9);
    expect(smokeOpacity(15)).toBeCloseTo(0.45);
    expect(smokeOpacity(0)).toBe(0);
  });

  it('pixel textures have the right size and transparent background', () => {
    const px = iconPixels(ICONS['!'], [255, 0, 0]);
    expect(px.length).toBe(10 * 12 * 4);
    expect(px[3]).toBe(0);
    const puff = puffPixels(16, [200, 200, 200]);
    expect(puff[3]).toBe(0); // corner is clear
    expect(puff[(8 * 16 + 8) * 4 + 3]).toBe(255); // centre is solid
  });
});

describe('createFx', () => {
  it('draws one cone per guard and camera on the player floor', () => {
    const fx = createFx(b, lights(), { cameraCones: 'full' });
    const v = view();
    fx.update(v, v, 1, 16);
    const s = fx.stats();
    expect(s.guardCones).toBe(v.guards.filter((g) => g.floor === 0).length);
    expect(s.cameraCones).toBe(v.cameras.filter((c) => c.floor === 0 && !c.disabled).length);
    expect(s.icons).toEqual([]);
    fx.dispose();
  });

  it('hides camera cones when they are off or EMP-disabled', () => {
    const v = view();
    const off = createFx(b, lights(), { cameraCones: 'off' });
    off.update(v, v, 1, 16);
    expect(off.stats().cameraCones).toBe(0);
    const on = createFx(b, lights(), { cameraCones: 'full' });
    const emp = { ...v, cameras: v.cameras.map((c) => ({ ...c, disabled: true })) };
    on.update(emp, emp, 1, 16);
    expect(on.stats().cameraCones).toBe(0);
  });

  it('shows icons over suspicious and alert guards', () => {
    const fx = createFx(b, lights(), { cameraCones: 'full' });
    const v = view();
    const modes = [GuardMode.Suspicious, GuardMode.Alert];
    const alerted = {
      ...v,
      guards: v.guards.map((g, i) => ({ ...g, floor: 0, mode: modes[i % 2] ?? GuardMode.Patrol })),
    };
    fx.update(alerted, alerted, 1, 16);
    expect(fx.stats().icons.sort()).toEqual(
      alerted.guards.map((g) => (g.mode === GuardMode.Alert ? '!' : '?')).sort(),
    );
  });

  it('hint mode draws short faint camera cones; an alarm shows the full cone in any mode', () => {
    expect(cameraConeLook('hint', 7000, false)).toEqual({
      range: 7000 * HINT_RANGE_SHARE,
      opacity: HINT_OPACITY,
    });
    expect(cameraConeLook('full', 7000, false)?.range).toBe(7000);
    expect(cameraConeLook('off', 7000, false)).toBeNull();
    expect(cameraConeLook('off', 7000, true)?.range).toBe(7000);
    expect(cameraConeLook('hint', 7000, true)?.range).toBe(7000);
    const v = view();
    const hint = createFx(b, lights(), { cameraCones: 'hint' });
    hint.update(v, v, 1, 16);
    expect(hint.stats().cameraCones).toBe(v.cameras.filter((c) => c.floor === 0).length);
    const off = createFx(b, lights(), { cameraCones: 'off' });
    off.onEvents([{ type: 'camera-alarm', camera: 0 }], v);
    off.update(v, v, 1, 16);
    expect(off.stats().cameraCones).toBe(v.cameras[0]?.floor === 0 ? 1 : 0);
  });

  it('turns noise events into rings that expire, and EMP into a pulse', () => {
    const fx = createFx(b, lights(), { cameraCones: 'full' });
    const v = view();
    fx.onEvents(
      [
        { type: 'noise', floor: 0, x: v.player.x, y: v.player.y, radius: 4000 },
        { type: 'noise', floor: 1, x: 0, y: 0, radius: 4000 },
      ],
      v,
    );
    expect(fx.stats().rings).toBe(1); // other floors' noises are not drawn
    fx.onEvents([{ type: 'gadget', gadget: Gadget.Emp, floor: 0, x: 10, y: 10 }], v);
    expect(fx.stats().rings).toBe(3);
    fx.update(v, v, 1, 2000);
    expect(fx.stats().rings).toBe(0);
  });

  it('draws smoke clouds on the player floor', () => {
    const fx = createFx(b, lights(), { cameraCones: 'full' });
    const v = view();
    const smoky = {
      ...v,
      smoke: [
        { floor: 0, x: 10, y: 10, ticks: 100 },
        { floor: 1, x: 3, y: 3, ticks: 100 },
      ],
    };
    fx.update(smoky, smoky, 1, 16);
    expect(fx.stats().smoke).toBe(1);
  });

  it('starts the alarm clock when the vault opens', () => {
    const fx = createFx(b, lights(), { cameraCones: 'full' });
    const v = view();
    fx.update(v, v, 1, 16);
    expect(fx.stats().alarm).toBe(-1);
    const open = { ...v, vault: { ...v.vault, open: true } };
    fx.update(open, open, 1, 16);
    fx.update(open, open, 1, 500);
    expect(fx.stats().alarm).toBeCloseTo(0.5);
  });
});
