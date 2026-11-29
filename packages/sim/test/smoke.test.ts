// Smoke: a 3×3 cloud that blocks line of sight for 240 ticks.
import { describe, expect, it } from 'vitest';
import { CAMERA_SPOT_TICKS, GADGET_CHARGES, SMOKE_TICKS } from '../src/constants';
import { canReach } from '../src/gadgets';
import { lineOfSight, smokeAt } from '../src/los';
import { step } from '../src/step';
import { getView } from '../src/view';
import { Gadget, GuardMode, type TimedTileEffect } from '../src/types';
import { OPEN_ROOM, guardAt, guardRun, inputOf, placePlayer, rowsGrid, run } from './helpers';

const STILL = inputOf();
const smoke = (targetX: number, targetY: number): number =>
  inputOf({ gadget: Gadget.Smoke, targetX, targetY });
const cloud = (x: number, y: number, ticks = SMOKE_TICKS, floor = 0): TimedTileEffect => ({
  floor,
  x,
  y,
  ticks,
});

describe('smokeAt', () => {
  it('covers the 3×3 tiles centred on the cloud, on its floor, while ticks > 0', () => {
    const clouds = [cloud(5, 4)];
    for (let y = 2; y <= 6; y++) {
      for (let x = 3; x <= 7; x++) {
        const inside = x >= 4 && x <= 6 && y >= 3 && y <= 5;
        expect(smokeAt(clouds, 0, x, y)).toBe(inside);
      }
    }
    expect(smokeAt(clouds, 1, 5, 4)).toBe(false);
    expect(smokeAt([cloud(5, 4, 0)], 0, 5, 4)).toBe(false);
    expect(smokeAt(undefined, 0, 5, 4)).toBe(false);
  });
});

describe('lineOfSight with smoke', () => {
  const grid = (clouds: TimedTileEffect[]) => ({ ...rowsGrid([OPEN_ROOM.slice()]), smoke: clouds });

  it('is blocked by smoke between the viewer and the target', () => {
    expect(lineOfSight(grid([]), 0, 1, 4, 10, 4)).toBe(true);
    expect(lineOfSight(grid([cloud(5, 4)]), 0, 1, 4, 10, 4)).toBe(false);
    expect(lineOfSight(grid([cloud(5, 1)]), 0, 1, 4, 10, 4)).toBe(true); // cloud off the line
    expect(lineOfSight(grid([cloud(5, 4, 1, 1)]), 0, 1, 4, 10, 4)).toBe(true); // other floor
  });

  it('hides a target standing in smoke and blinds a viewer in smoke', () => {
    expect(lineOfSight(grid([cloud(10, 4)]), 0, 1, 4, 9, 4)).toBe(false); // target at cloud edge
    expect(lineOfSight(grid([cloud(1, 4)]), 0, 2, 4, 10, 4)).toBe(false); // viewer at cloud edge
    expect(lineOfSight(grid([cloud(5, 4)]), 0, 5, 4, 5, 4)).toBe(false); // same smoky tile
  });
});

describe('smoke grenade in step', () => {
  it('lands with a gadget event, uses a charge and lasts exactly 240 ticks', () => {
    const s = guardRun(OPEN_ROOM, []);
    placePlayer(s, 0, 3, 4);
    expect(step(s, smoke(6, 4))).toEqual([
      { type: 'gadget', gadget: Gadget.Smoke, floor: 0, x: 6, y: 4 },
    ]);
    expect(s.player.charges[Gadget.Smoke]).toBe(GADGET_CHARGES.smoke - 1);
    expect(getView(s).smoke).toEqual([cloud(6, 4)]);
    run(s, STILL, SMOKE_TICKS - 1);
    expect(s.smoke).toEqual([cloud(6, 4, 1)]);
    step(s, STILL);
    expect(s.smoke).toEqual([]);
  });

  it('blocks a guard’s view of the player until it clears', () => {
    // Guard at (2, 4) facing east; the player 4 tiles in front at (6, 4) would gain 6 per tick.
    const s = guardRun(OPEN_ROOM, [{ id: 'g', floor: 0, patrol: [[2, 4]], facing: 0 }]);
    placePlayer(s, 0, 6, 4);
    step(s, smoke(4, 4)); // lands before the guards look this tick
    run(s, STILL, SMOKE_TICKS - 1);
    expect(guardAt(s)).toMatchObject({ suspicion: 0, mode: GuardMode.Patrol });
    step(s, STILL); // cleared
    expect(guardAt(s)).toMatchObject({ suspicion: 6, mode: GuardMode.Suspicious });
  });

  it('control: without smoke the same guard sees the player at once', () => {
    const s = guardRun(OPEN_ROOM, [{ id: 'g', floor: 0, patrol: [[2, 4]], facing: 0 }]);
    placePlayer(s, 0, 6, 4);
    step(s, STILL);
    expect(guardAt(s).suspicion).toBe(6);
  });

  it('blinds a camera looking through it', () => {
    const s = guardRun(
      OPEN_ROOM,
      [],
      [{ floor: 0, x: 0, y: 4, angleMin: 0, angleMax: 0, period: 1 }],
    );
    placePlayer(s, 0, 6, 4);
    step(s, smoke(3, 4));
    run(s, STILL, 2 * CAMERA_SPOT_TICKS);
    expect(s.cameras[0]?.spotTicks).toBe(0);
    expect(s.heat).toBe(0);
  });

  it('does not stop a throw through or into it', () => {
    const s = guardRun(OPEN_ROOM, []);
    placePlayer(s, 0, 3, 4);
    step(s, smoke(5, 4));
    expect(canReach(s, Gadget.Decoy, 8, 4)).toBe(true);
    expect(canReach(s, Gadget.Smoke, 5, 4)).toBe(true);
  });
});
