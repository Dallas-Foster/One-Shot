// Cameras (docs/spec-sim.md, Cameras). A camera sits at the centre of its tile and sweeps linearly
// from angleMin to angleMax and back once every `period` ticks (a triangle wave, clockwise span
// from angleMin to angleMax). The angle is a function of the tick, so it needs no stepping.
// The player in view for CAMERA_SPOT_TICKS consecutive ticks = one camera alarm: Heat +25, clean
// lost, and the CAMERA_ALARM_GUARDS nearest non-ALERT guards on that floor investigate the spot.
// The player must leave the view before the same camera can alarm again.
// While EMP-disabled (disabledTicks > 0) a camera keeps sweeping but sees nothing.
import {
  CAMERA_ALARM_GUARDS,
  CAMERA_HALF_ANGLE_DEG,
  CAMERA_RANGE_UNITS,
  CAMERA_SPOT_TICKS,
} from './constants';
import { dist2, normDeg } from './fixed';
import { startInvestigate } from './guard-states';
import { cameraAlarmHeat } from './heat';
import { canSee } from './los';
import { tileCentre } from './run';
import { GuardMode, type Building, type RunState, type SimEvent } from './types';

type CameraDef = Building['cameras'][number];

/** Sweep angle at a tick: angleMin at tick 0, angleMax at half a period, back at a full period. */
export function cameraAngle(def: CameraDef, tick: number): number {
  const span = normDeg(def.angleMax - def.angleMin);
  if (def.period < 1 || span === 0) return normDeg(def.angleMin);
  const phase = tick % def.period;
  const tri = 2 * phase <= def.period ? 2 * phase : 2 * (def.period - phase); // 0…period…0
  return normDeg(def.angleMin + Math.trunc((span * tri) / def.period));
}

/** Guard indices to send to a camera alarm: nearest non-ALERT guards on the floor, ties by index. */
export function alarmResponders(s: RunState, floor: number, x: number, y: number): number[] {
  const near: { i: number; d2: number }[] = [];
  s.guards.forEach((g, i) => {
    if (g.floor === floor && g.mode !== GuardMode.Alert)
      near.push({ i, d2: dist2(g.x, g.y, x, y) });
  });
  near.sort((a, b) => a.d2 - b.d2 || a.i - b.i);
  return near.slice(0, CAMERA_ALARM_GUARDS).map((n) => n.i);
}

/** Camera alarm from camera `index`, with the player at the spot. */
export function cameraAlarm(s: RunState, index: number, events: SimEvent[]): void {
  const p = s.player;
  events.push({ type: 'camera-alarm', camera: index });
  cameraAlarmHeat(s, events);
  for (const i of alarmResponders(s, p.floor, p.x, p.y)) startInvestigate(s, i, p.x, p.y, events);
}

/** Cameras phase of step: sweep, EMP countdown, spotting and alarms, in array order. */
export function updateCameras(s: RunState, events: SimEvent[]): void {
  const p = s.player;
  for (let i = 0; i < s.cameras.length; i++) {
    const c = s.cameras[i];
    const def = s.building.cameras[i];
    if (c === undefined || def === undefined) continue;
    c.angle = cameraAngle(def, s.tick);
    if (c.disabledTicks > 0) {
      c.disabledTicks -= 1;
      c.spotTicks = 0;
      continue;
    }
    const viewer = {
      floor: def.floor,
      x: tileCentre(def.x),
      y: tileCentre(def.y),
      facing: c.angle,
    };
    if (!canSee(s, viewer, p, CAMERA_RANGE_UNITS, CAMERA_HALF_ANGLE_DEG)) {
      c.spotTicks = 0;
      continue;
    }
    if (c.spotTicks >= CAMERA_SPOT_TICKS) continue; // already alarmed for this sighting
    c.spotTicks += 1;
    if (c.spotTicks === CAMERA_SPOT_TICKS) cameraAlarm(s, i, events);
  }
}
