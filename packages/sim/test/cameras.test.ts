import { describe, expect, it } from 'vitest';
import { CAMERA_SPOT_TICKS, HEAT_CAMERA_ALARM } from '../src/constants';
import { alarmResponders, cameraAngle } from '../src/cameras';
import { createRun } from '../src/run';
import { step } from '../src/step';
import { GuardMode, type Building, type RunState } from '../src/types';
import {
  OPEN_ROOM,
  centre,
  guardAt,
  guardRun,
  inputOf,
  placePlayer,
  run,
  tinyBuilding,
} from './helpers';

type CameraDef = Building['cameras'][number];
const cam = (angleMin: number, angleMax: number, period: number): CameraDef => ({
  floor: 0,
  x: 0,
  y: 4,
  angleMin,
  angleMax,
  period,
});
const STILL = inputOf();

describe('cameraAngle', () => {
  it('sweeps linearly min → max → min over one period', () => {
    const c = cam(90, 180, 120);
    expect([0, 15, 30, 60, 90, 120, 135].map((t) => cameraAngle(c, t))).toEqual([
      90, 112, 135, 180, 135, 90, 112,
    ]);
  });

  it('sweeps clockwise across 0°, handles odd periods, and holds still when min = max', () => {
    const wrap = cam(315, 45, 60);
    expect([0, 15, 30, 45].map((t) => cameraAngle(wrap, t))).toEqual([315, 0, 45, 0]);
    const odd = cam(0, 70, 7);
    expect([0, 1, 3, 4, 6, 7].map((t) => cameraAngle(odd, t))).toEqual([0, 20, 60, 60, 20, 0]);
    expect(cameraAngle(cam(200, 200, 90), 45)).toBe(200);
  });

  it('is what createRun starts with, and updates every tick in step', () => {
    const s = createRun(tinyBuilding(), { seed: 1, entry: 0, unlockedFloors: 2, mode: 'dry' });
    const def = s.building.cameras[0];
    if (def === undefined) throw new Error('no camera');
    expect(s.cameras[0]?.angle).toBe(cameraAngle(def, 0));
    for (let t = 0; t < 40; t++) {
      step(s, STILL);
      expect(s.cameras[0]?.angle).toBe(cameraAngle(def, t));
    }
  });
});

/** A camera in the west wall looking east along row 4, the player 3 tiles in front of it. */
function watched(guards: Building['guards'] = []): RunState {
  const s = guardRun(OPEN_ROOM, guards, [cam(0, 0, 1)]);
  placePlayer(s, 0, 3, 4);
  return s;
}

describe('camera alarm', () => {
  it(`fires after ${CAMERA_SPOT_TICKS} consecutive ticks in view: Heat +25, clean lost`, () => {
    const s = watched();
    expect(run(s, STILL, CAMERA_SPOT_TICKS - 1)).toEqual([]);
    expect(s.cameras[0]?.spotTicks).toBe(CAMERA_SPOT_TICKS - 1);
    expect(s.clean).toBe(true);
    expect(step(s, STILL)).toEqual([
      { type: 'camera-alarm', camera: 0 },
      { type: 'heat', heat: HEAT_CAMERA_ALARM, delta: HEAT_CAMERA_ALARM },
    ]);
    expect(s.heat).toBe(HEAT_CAMERA_ALARM);
    expect(s.clean).toBe(false);
  });

  it('fires once per sighting; leaving the view re-arms it', () => {
    const s = watched();
    const first = run(s, STILL, 60).filter((e) => e.type === 'camera-alarm');
    expect(first).toHaveLength(1);
    s.player.floor = 1;
    step(s, STILL);
    expect(s.cameras[0]?.spotTicks).toBe(0);
    s.player.floor = 0;
    run(s, STILL, CAMERA_SPOT_TICKS);
    expect(s.heat).toBe(2 * HEAT_CAMERA_ALARM);
  });

  it('needs consecutive ticks: a break resets the count', () => {
    const s = watched();
    run(s, STILL, 10);
    s.player.y = centre(1); // out of the cone
    step(s, STILL);
    s.player.y = centre(4);
    run(s, STILL, CAMERA_SPOT_TICKS - 1);
    expect(s.heat).toBe(0);
    step(s, STILL);
    expect(s.heat).toBe(HEAT_CAMERA_ALARM);
  });

  it('does not see through walls', () => {
    const s = guardRun(
      OPEN_ROOM.map((row, y) => (y === 4 ? '100100000000001' : row)),
      [],
      [cam(0, 0, 1)],
    );
    placePlayer(s, 0, 5, 4);
    run(s, STILL, 60);
    expect(s.heat).toBe(0);
    expect(s.clean).toBe(true);
  });

  it('is blind while EMP-disabled, then counts from zero', () => {
    const s = watched();
    const c = s.cameras[0];
    if (c === undefined) throw new Error('no camera');
    c.disabledTicks = 20;
    run(s, STILL, 20);
    expect(c).toMatchObject({ disabledTicks: 0, spotTicks: 0 });
    run(s, STILL, CAMERA_SPOT_TICKS - 1);
    expect(s.heat).toBe(0);
    step(s, STILL);
    expect(s.heat).toBe(HEAT_CAMERA_ALARM);
  });

  it('sends the 2 nearest guards on the floor (ties by index) to investigate the spot', () => {
    // Guards face east, away from the player at (3, 4).
    const s = watched([
      { id: 'ne', floor: 0, patrol: [[12, 1]], facing: 0 }, // d² 90 tiles²
      { id: 'se', floor: 0, patrol: [[12, 7]], facing: 0 }, // d² 90, loses the tie to 'ne'
      { id: 'near', floor: 0, patrol: [[8, 7]], facing: 0 }, // d² 34
      { id: 'upstairs', floor: 1, patrol: [[3, 4]], facing: 0 },
    ]);
    const events = run(s, STILL, CAMERA_SPOT_TICKS);
    expect(events.filter((e) => e.type === 'guard-mode')).toEqual([
      { type: 'guard-mode', guard: 2, mode: GuardMode.Investigate },
      { type: 'guard-mode', guard: 0, mode: GuardMode.Investigate },
    ]);
    expect(guardAt(s, 2)).toMatchObject({ targetX: centre(3), targetY: centre(4) });
    expect(guardAt(s, 1).mode).toBe(GuardMode.Patrol);
    expect(guardAt(s, 3).mode).toBe(GuardMode.Patrol);
  });

  it('skips ALERT guards when picking responders', () => {
    const s = watched([
      { id: 'a', floor: 0, patrol: [[4, 4]], facing: 0 },
      { id: 'b', floor: 0, patrol: [[6, 4]], facing: 0 },
      { id: 'c', floor: 0, patrol: [[9, 4]], facing: 0 },
    ]);
    guardAt(s, 0).mode = GuardMode.Alert;
    expect(alarmResponders(s, 0, centre(3), centre(4))).toEqual([1, 2]);
  });
});
