import { describe, expect, it } from 'vitest';
import {
  CAMERA_HALF_ANGLE_DEG,
  CAMERA_RANGE_UNITS,
  GUARD_VISION_HALF_ANGLE_DEG,
  GUARD_VISION_RANGE_UNITS,
  INTERACT_DOOR_TICKS,
  INTERACT_GLASS_TICKS,
  INTERACT_KEYCARD_TICKS,
  INTERACT_LOOT_TICKS,
} from '../src/constants';
import { createRun } from '../src/run';
import { getView, interactTotal, tileChanges } from '../src/view';
import { InteractKind, RunStatus, Tile, type CreateOpts } from '../src/types';
import { centre, tinyBuilding } from './helpers';

const opts: CreateOpts = { seed: 3, entry: 0, unlockedFloors: 2, mode: 'dry' };

describe('getView', () => {
  it('snapshots the initial run', () => {
    const v = getView(createRun(tinyBuilding(), opts));
    expect(v.tick).toBe(0);
    expect(v.status).toBe(RunStatus.Running);
    expect(v.player).toMatchObject({ floor: 0, x: centre(1), y: centre(1), carriedValue: 0 });
    expect(v.player.interact).toEqual({ kind: InteractKind.None, progress: 0, total: 0 });
    expect(v.guards).toEqual([
      {
        floor: 0,
        x: centre(6),
        y: centre(1),
        facing: 0,
        mode: 0,
        suspicion: 0,
        cone: { range: GUARD_VISION_RANGE_UNITS, halfAngle: GUARD_VISION_HALF_ANGLE_DEG },
      },
    ]);
    expect(v.cameras).toEqual([
      {
        floor: 1,
        x: centre(7),
        y: centre(4),
        angle: 90,
        disabled: false,
        cone: { range: CAMERA_RANGE_UNITS, halfAngle: CAMERA_HALF_ANGLE_DEG },
      },
    ]);
    expect(v.tileChanges).toEqual([]);
    expect(v.policeClock).toBeNull();
    expect(v.police).toEqual([]);
    expect(v.heat).toBe(0);
    expect(v.clean).toBe(true);
  });

  it('shares no objects with the state', () => {
    const s = createRun(tinyBuilding(), opts);
    s.smoke.push({ floor: 0, x: 2, y: 2, ticks: 10 });
    const v = getView(s);
    s.player.charges[1] = 0;
    s.player.keycards.red = true;
    s.lootTaken[0] = true;
    s.keycardTaken[0] = true;
    const smoke = s.smoke[0];
    if (smoke) smoke.ticks = 0;
    expect(v.player.charges[1]).toBe(2);
    expect(v.player.keycards.red).toBe(false);
    expect(v.lootTaken[0]).toBe(false);
    expect(v.keycardTaken[0]).toBe(false);
    expect(v.smoke[0]?.ticks).toBe(10);
  });

  it('reports the police clock, police units and disabled cameras', () => {
    const s = createRun(tinyBuilding(), opts);
    s.police.clock = 900;
    s.police.units.push({ floor: 0, x: 8500, y: 1500, facing: 180, path: [1, 2], pathIndex: 0 });
    const cam = s.cameras[0];
    if (cam) cam.disabledTicks = 5;
    const v = getView(s);
    expect(v.policeClock).toBe(900);
    expect(v.police).toEqual([{ floor: 0, x: 8500, y: 1500, facing: 180 }]);
    expect(v.cameras[0]?.disabled).toBe(true);
  });

  it('lists tiles changed from the building JSON', () => {
    const s = createRun(tinyBuilding(), opts);
    const f0 = s.tiles[0];
    const f1 = s.tiles[1];
    if (!f0 || !f1) throw new Error('fixture has two floors');
    f0[3 * 12 + 5] = Tile.OpenDoor; // the door at (5, 3)
    f1[2 * 12 + 8] = Tile.OpenDoor; // the red door at (8, 2)
    expect(tileChanges(s)).toEqual([
      { floor: 0, x: 5, y: 3, tile: Tile.OpenDoor },
      { floor: 1, x: 8, y: 2, tile: Tile.OpenDoor },
    ]);
    expect(getView(s).tileChanges).toHaveLength(2);
  });

  it('gives interact progress against the spec hold times', () => {
    expect(interactTotal(InteractKind.None)).toBe(0);
    expect(interactTotal(InteractKind.Door)).toBe(INTERACT_DOOR_TICKS);
    expect(interactTotal(InteractKind.Keycard)).toBe(INTERACT_KEYCARD_TICKS);
    expect(interactTotal(InteractKind.Loot)).toBe(INTERACT_LOOT_TICKS);
    expect(interactTotal(InteractKind.Glass)).toBe(INTERACT_GLASS_TICKS);
    expect(interactTotal(InteractKind.Lock)).toBe(0);
    expect(interactTotal(InteractKind.Drill)).toBe(0); // drill progress is vault.drillTicks
    const s = createRun(tinyBuilding(), opts);
    s.player.interact = { kind: InteractKind.Loot, index: 0, ticks: 7 };
    expect(getView(s).player.interact).toEqual({ kind: InteractKind.Loot, progress: 7, total: 15 });
  });
});
