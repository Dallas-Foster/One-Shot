// Effects layer (docs/spec-client.md, Rendering → Guards and cameras, Effects): vision cones for
// guards and cameras, "?"/"!" sprites over guards, noise rings from SimEvents, smoke billboards,
// decoy blinks, the EMP pulse, drill sparks, and the alarm wash once the vault opens. Everything is
// drawn from RunView and SimEvents; nothing here feeds back into the sim.
import * as THREE from 'three';
import {
  EMP_RADIUS_UNITS,
  Gadget,
  GuardMode,
  SMOKE_TICKS,
  SUB,
  type Building,
  type RunView,
  type SimEvent,
} from '@one-job/sim';
import { lerpAngleDeg, lerpPose } from '../game/interp';
import { AlarmWash, type SceneLights } from './alarm';
import { sightBlocker, type Blocked } from './cone-geometry';
import {
  CAMERA_ALARM_COLOR,
  CAMERA_CONE_COLOR,
  CONE_COLORS,
  CONE_OPACITY,
  growFans,
  type ConeFan,
} from './fx-cones';
import { EMP_COLOR, EMP_PULSE_SECONDS, PulsePool } from './fx-pulses';
import { dotTexture, iconTexture, puffTexture } from './fx-textures';
import { currentTiles, floorY, SLAB_H } from './level';

export const ICON_HEIGHT = 1.3;
export const SMOKE_PUFFS = 7;
export const CAMERA_FLASH_SECONDS = 1.5;

/** Which icon a guard shows: "!" when alert, "?" while suspicious, investigating or searching. */
export function iconFor(mode: number): '?' | '!' | null {
  if (mode === GuardMode.Alert) return '!';
  if (mode === GuardMode.Suspicious || mode === GuardMode.Investigate || mode === GuardMode.Search)
    return '?';
  return null;
}

/** Smoke opacity from ticks left: full, fading over the last second. */
export function smokeOpacity(ticks: number): number {
  return Math.max(0, Math.min(1, ticks / 30)) * 0.9;
}

// Fixed puff layout inside a 3×3-tile cloud: offsets in tiles and heights.
const PUFF_OFFSETS: readonly [number, number, number][] = [
  [0, 0, 0.55],
  [0.8, 0.3, 0.35],
  [-0.7, 0.5, 0.45],
  [0.3, -0.8, 0.4],
  [-0.5, -0.6, 0.7],
  [0.7, -0.2, 0.9],
  [-0.2, 0.8, 0.85],
];

/**
 * Camera cones: 'hint' (default) draws a short, faint cone that shows which way each camera looks
 * but not how far it sees; 'full' shows the real cone (the rewarded Scout Cam, docs/spec-money.md);
 * 'off' draws none. In every mode a camera that raises the alarm flashes its full cone red.
 */
export type CameraConeMode = 'hint' | 'full' | 'off';
export type FxOptions = { cameraCones: CameraConeMode };

/** Hint cones reach this share of the real range, at this opacity. */
export const HINT_RANGE_SHARE = 0.3;
export const HINT_OPACITY = 0.12;

/** Range and opacity a camera cone is drawn with, or null if it is not drawn. */
export function cameraConeLook(
  mode: CameraConeMode,
  range: number,
  alarmed: boolean,
): { range: number; opacity: number } | null {
  if (alarmed || mode === 'full') return { range, opacity: CONE_OPACITY };
  if (mode === 'hint') return { range: range * HINT_RANGE_SHARE, opacity: HINT_OPACITY };
  return null;
}

export type FxRenderer = {
  readonly object: THREE.Object3D;
  /** Events from the ticks run since the last frame. */
  onEvents(events: readonly SimEvent[], view: RunView): void;
  update(prev: RunView, cur: RunView, alpha: number, dtMs: number): void;
  /** Counts for tests and the dev overlay. */
  stats(): {
    guardCones: number;
    cameraCones: number;
    icons: string[];
    rings: number;
    smoke: number;
    alarm: number;
  };
  dispose(): void;
};

export function createFx(b: Building, lights: SceneLights, opts: FxOptions): FxRenderer {
  const object = new THREE.Group();
  const guardFans: ConeFan[] = [];
  const cameraFans: ConeFan[] = [];
  const pulses = new PulsePool();
  object.add(pulses.object);
  const alarm = new AlarmWash(lights);
  const cameraFlash = new Map<number, number>(); // camera index → seconds left

  const icons = { '?': iconTexture('?'), '!': iconTexture('!') };
  const iconMats = {
    '?': new THREE.SpriteMaterial({ map: icons['?'], depthTest: false }),
    '!': new THREE.SpriteMaterial({ map: icons['!'], depthTest: false }),
  };
  const iconSprites: THREE.Sprite[] = [];
  const puffTex = puffTexture();
  const smokeGroups: { group: THREE.Group; mats: THREE.SpriteMaterial[] }[] = [];
  const dotRed = dotTexture([255, 60, 40]);
  const dotSpark = dotTexture([255, 210, 120]);
  const decoyMat = new THREE.SpriteMaterial({
    map: dotRed,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const decoySprites: THREE.Sprite[] = [];
  const sparkMat = new THREE.SpriteMaterial({
    map: dotSpark,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const spark = new THREE.Sprite(sparkMat);
  object.add(spark);

  let time = 0;
  let blockKey = '';
  let blocked: Blocked = () => true;

  const blockerFor = (v: RunView, floor: number): Blocked => {
    const key = `${floor}:${v.tileChanges.length}:${v.smoke.map((s) => `${s.floor},${s.x},${s.y},${s.ticks > 0}`).join(';')}`;
    if (key !== blockKey) {
      blockKey = key;
      const f = b.floors[floor];
      blocked = sightBlocker(
        currentTiles(b, v.tileChanges, floor),
        f?.width ?? 0,
        f?.height ?? 0,
        v.smoke,
        floor,
      );
    }
    return blocked;
  };

  const sprite = (pool: THREE.Sprite[], i: number, mat: THREE.SpriteMaterial): THREE.Sprite => {
    let s = pool[i];
    if (s === undefined) {
      s = new THREE.Sprite(mat);
      s.renderOrder = 4;
      pool[i] = s;
      object.add(s);
    }
    return s;
  };

  const updateSmoke = (v: RunView, floor: number): void => {
    while (smokeGroups.length < v.smoke.length) {
      const group = new THREE.Group();
      const mats = PUFF_OFFSETS.map(
        () => new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false }),
      );
      mats.forEach((m) => group.add(new THREE.Sprite(m)));
      smokeGroups.push({ group, mats });
      object.add(group);
    }
    smokeGroups.forEach((g, i) => {
      const s = v.smoke[i];
      g.group.visible = s !== undefined && s.floor === floor && s.ticks > 0;
      if (s === undefined || !g.group.visible) return;
      const age = (SMOKE_TICKS - s.ticks) / 30;
      g.group.position.set(s.x + 0.5, floorY(floor) + SLAB_H, s.y + 0.5);
      g.group.children.forEach((c, k) => {
        const [ox, oy, h] = PUFF_OFFSETS[k] ?? [0, 0, 0.5];
        const swell = Math.min(1, 0.4 + age * 1.5);
        c.position.set(ox * swell, h + Math.sin(time * 0.8 + k) * 0.06, oy * swell);
        c.scale.setScalar(1.5 * swell);
        const m = g.mats[k];
        if (m !== undefined) {
          m.opacity = smokeOpacity(s.ticks);
          m.rotation = time * 0.15 * (k % 2 === 0 ? 1 : -1) + k;
        }
      });
    });
  };

  return {
    object,
    onEvents(events, view) {
      const floor = view.player.floor;
      for (const e of events) {
        if (e.type === 'noise' && e.floor === floor) pulses.noise(e.floor, e.x, e.y, e.radius);
        if (e.type === 'gadget' && e.gadget === Gadget.Emp) {
          pulses.spawn(
            e.floor,
            e.x + 0.5,
            e.y + 0.5,
            EMP_RADIUS_UNITS / SUB,
            EMP_COLOR,
            EMP_PULSE_SECONDS,
            0.95,
          );
          pulses.spawn(
            e.floor,
            e.x + 0.5,
            e.y + 0.5,
            (EMP_RADIUS_UNITS / SUB) * 0.6,
            0xbfeaff,
            EMP_PULSE_SECONDS * 0.7,
            0.8,
          );
        }
        if (e.type === 'camera-alarm') cameraFlash.set(e.camera, CAMERA_FLASH_SECONDS);
      }
    },
    update(prev, cur, alpha, dtMs) {
      time += dtMs / 1000;
      const floor = cur.player.floor;
      const block = blockerFor(cur, floor);

      growFans(guardFans, cur.guards.length, object, CONE_COLORS[GuardMode.Patrol] ?? 0xffffff);
      guardFans.forEach((fan, i) => {
        const g = cur.guards[i];
        fan.mesh.visible = g !== undefined && g.floor === floor;
        const icon = sprite(iconSprites, i, iconMats['?']);
        icon.visible = false;
        if (g === undefined || !fan.mesh.visible) return;
        const p = lerpPose(prev.guards[i], g, alpha);
        fan.set(floor, p.x, p.y, p.facing, g.cone.range, g.cone.halfAngle, block);
        fan.material.color.setHex(CONE_COLORS[g.mode] ?? 0xffffff);
        const kind = iconFor(g.mode);
        if (kind !== null) {
          icon.material = iconMats[kind];
          icon.visible = true;
          icon.position.set(
            p.x / SUB,
            floorY(floor) + ICON_HEIGHT + Math.sin(time * 6) * 0.04,
            p.y / SUB,
          );
          icon.scale.set(0.36, 0.44, 1);
        }
      });

      growFans(cameraFans, cur.cameras.length, object, CAMERA_CONE_COLOR);
      for (const [k, left] of cameraFlash) {
        if (left - dtMs / 1000 <= 0) cameraFlash.delete(k);
        else cameraFlash.set(k, left - dtMs / 1000);
      }
      cameraFans.forEach((fan, i) => {
        const c = cur.cameras[i];
        const look =
          c === undefined
            ? null
            : cameraConeLook(opts.cameraCones, c.cone.range, cameraFlash.has(i));
        fan.mesh.visible = look !== null && c !== undefined && c.floor === floor && !c.disabled;
        if (c === undefined || look === null || !fan.mesh.visible) return;
        const pc = prev.cameras[i];
        const angle = pc === undefined ? c.angle : lerpAngleDeg(pc.angle, c.angle, alpha);
        fan.set(floor, c.x, c.y, angle, look.range, c.cone.halfAngle, block);
        fan.material.opacity = look.opacity;
        const flash = cameraFlash.has(i) && Math.floor(time * 6) % 2 === 0;
        fan.material.color.setHex(flash ? CAMERA_ALARM_COLOR : CAMERA_CONE_COLOR);
      });

      updateSmoke(cur, floor);
      decoySprites.forEach((s) => (s.visible = false));
      cur.decoys.forEach((d, i) => {
        const s = sprite(decoySprites, i, decoyMat);
        s.visible = d.floor === floor && d.ticks > 0 && Math.floor(time * 4) % 2 === 0;
        s.position.set(d.x + 0.5, floorY(floor) + SLAB_H + 0.15, d.y + 0.5);
        s.scale.setScalar(0.3);
      });

      const v = b.vault;
      spark.visible = cur.vault.drillTicks > 0 && floor === v.floor && Math.sin(time * 40) > -0.3;
      spark.position.set(
        v.doorX + 0.5 + Math.sin(time * 23) * 0.08,
        floorY(v.floor) + 0.6 + Math.cos(time * 31) * 0.08,
        v.doorY + 0.5,
      );
      spark.scale.setScalar(0.25 + 0.15 * Math.abs(Math.sin(time * 17)));

      pulses.update(dtMs, floor);
      alarm.update(cur.vault.open, dtMs);
    },
    stats() {
      return {
        guardCones: guardFans.filter((f) => f.mesh.visible).length,
        cameraCones: cameraFans.filter((f) => f.mesh.visible).length,
        icons: iconSprites
          .filter((s) => s.visible)
          .map((s) => (s.material === iconMats['!'] ? '!' : '?')),
        rings: pulses.active(),
        smoke: smokeGroups.filter((g) => g.group.visible).length,
        alarm: alarm.seconds,
      };
    },
    dispose() {
      alarm.reset();
      for (const f of [...guardFans, ...cameraFans]) f.dispose();
      pulses.dispose();
      for (const t of [icons['?'], icons['!'], puffTex, dotRed, dotSpark]) t.dispose();
      for (const m of [iconMats['?'], iconMats['!'], decoyMat, sparkMat]) m.dispose();
      for (const g of smokeGroups) for (const m of g.mats) m.dispose();
    },
  };
}
