// EMP puck: cameras within 4 tiles of the target are disabled for 300 ticks.
import { describe, expect, it } from 'vitest';
import {
  CAMERA_SPOT_TICKS,
  EMP_DISABLE_TICKS,
  GADGET_CHARGES,
  HEAT_CAMERA_ALARM,
} from '../src/constants';
import { empBlast } from '../src/gadgets';
import { step } from '../src/step';
import { getView } from '../src/view';
import { Gadget, type Building, type CameraState, type RunState } from '../src/types';
import { OPEN_ROOM, guardRun, inputOf, placePlayer, run } from './helpers';

const STILL = inputOf();
const emp = (targetX: number, targetY: number): number =>
  inputOf({ gadget: Gadget.Emp, targetX, targetY });

type CameraDef = Building['cameras'][number];
/** A fixed camera looking east. */
const cam = (floor: number, x: number, y: number): CameraDef => ({
  floor,
  x,
  y,
  angleMin: 0,
  angleMax: 0,
  period: 1,
});

function camera(s: RunState, i: number): CameraState {
  const c = s.cameras[i];
  if (c === undefined) throw new Error(`no camera ${i}`);
  return c;
}

/** Camera 0 in the west wall at (0, 4) looks east at the player on (3, 4). */
function watched(extra: CameraDef[] = []): RunState {
  const s = guardRun(OPEN_ROOM, [], [cam(0, 0, 4), ...extra]);
  placePlayer(s, 0, 3, 4);
  return s;
}

describe('empBlast', () => {
  it('disables cameras whose tile centre is within 4 tiles (inclusive) on the same floor', () => {
    const s = watched([cam(0, 0, 1), cam(1, 0, 4), cam(0, 8, 4)]);
    empBlast(s, 0, 4, 4);
    expect(s.cameras.map((c) => c.disabledTicks)).toEqual([
      EMP_DISABLE_TICKS, // (0, 4): exactly 4 tiles
      0, // (0, 1): d² = 25 tiles²
      0, // floor 1
      EMP_DISABLE_TICKS, // (8, 4): exactly 4 tiles east
    ]);
  });

  it('keeps a longer remaining disable time', () => {
    const s = watched();
    camera(s, 0).disabledTicks = 500;
    empBlast(s, 0, 3, 4);
    expect(camera(s, 0).disabledTicks).toBe(500);
    camera(s, 0).disabledTicks = 10;
    empBlast(s, 0, 3, 4);
    expect(camera(s, 0).disabledTicks).toBe(EMP_DISABLE_TICKS);
  });
});

describe('EMP puck in step', () => {
  it('uses its single charge with a gadget event; a second throw does nothing', () => {
    const s = watched();
    expect(step(s, emp(3, 4))).toEqual([
      { type: 'gadget', gadget: Gadget.Emp, floor: 0, x: 3, y: 4 },
    ]);
    expect(s.player.charges[Gadget.Emp]).toBe(GADGET_CHARGES.emp - 1);
    expect(step(s, emp(3, 4))).toEqual([]);
    expect(s.player.charges[Gadget.Emp]).toBe(0);
  });

  it('a throw with no camera in range is still a valid throw and uses the charge', () => {
    const s = guardRun(OPEN_ROOM, [], []);
    placePlayer(s, 0, 3, 4);
    expect(step(s, emp(5, 4))).toHaveLength(1);
    expect(s.player.charges[Gadget.Emp]).toBe(0);
  });

  it('stops a camera alarm that was about to fire, for exactly 300 ticks', () => {
    const s = watched();
    run(s, STILL, CAMERA_SPOT_TICKS - 1); // one tick from the alarm
    expect(camera(s, 0).spotTicks).toBe(CAMERA_SPOT_TICKS - 1);

    step(s, emp(3, 4)); // the EMP lands before the cameras look this tick
    expect(camera(s, 0)).toMatchObject({ spotTicks: 0, disabledTicks: EMP_DISABLE_TICKS - 1 });
    expect(run(s, STILL, EMP_DISABLE_TICKS - 1)).toEqual([]);
    expect(camera(s, 0).disabledTicks).toBe(0);
    expect(s.heat).toBe(0);
    expect(s.clean).toBe(true);

    // Back on: it counts from zero, so the alarm comes CAMERA_SPOT_TICKS ticks later.
    run(s, STILL, CAMERA_SPOT_TICKS - 1);
    expect(s.heat).toBe(0);
    expect(step(s, STILL)).toContainEqual({ type: 'camera-alarm', camera: 0 });
    expect(s.heat).toBe(HEAT_CAMERA_ALARM);
    expect(s.clean).toBe(false);
  });

  it('getView shows the camera disabled while it is off', () => {
    const s = watched();
    expect(getView(s).cameras[0]?.disabled).toBe(false);
    step(s, emp(3, 4));
    expect(getView(s).cameras[0]?.disabled).toBe(true);
    run(s, STILL, EMP_DISABLE_TICKS - 2);
    expect(getView(s).cameras[0]?.disabled).toBe(true);
    step(s, STILL);
    expect(getView(s).cameras[0]?.disabled).toBe(false);
  });
});
