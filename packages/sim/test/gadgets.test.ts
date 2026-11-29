// Gadget throw rules (range, throw line, target tile, charges) and the decoy radio.
import { describe, expect, it } from 'vitest';
import {
  DECOY_NOISE_TICKS,
  DECOY_THROW_RANGE_UNITS,
  EMP_THROW_RANGE_UNITS,
  GADGET_CHARGES,
  NOISE_DECOY_INTERVAL_TICKS,
  NOISE_DECOY_RADIUS_UNITS,
  SMOKE_THROW_RANGE_UNITS,
} from '../src/constants';
import { canReach, canThrow, throwGadget, throwRange } from '../src/gadgets';
import { hash } from '../src/hash';
import { step } from '../src/step';
import { Gadget, GuardMode, Tile, type Building, type RunState, type SimEvent } from '../src/types';
import { OPEN_ROOM, centre, guardAt, guardRun, inputOf, placePlayer, run } from './helpers';

const STILL = inputOf();
const fire = (gadget: number, targetX: number, targetY: number): number =>
  inputOf({ gadget, targetX, targetY });

/** OPEN_ROOM on floor 0 with optional row overrides; the player stands at (3, 4). */
function thrower(rows: readonly string[] = OPEN_ROOM, guards: Building['guards'] = []): RunState {
  const s = guardRun(rows, guards);
  placePlayer(s, 0, 3, 4);
  return s;
}

/** OPEN_ROOM with row 4 replaced. */
const row4 = (row: string): string[] => OPEN_ROOM.map((r, y) => (y === 4 ? row : r));

describe('throwRange', () => {
  it('is 6 tiles for the decoy, 5 for EMP and smoke, 0 for the cutter and other codes', () => {
    expect(throwRange(Gadget.Decoy)).toBe(DECOY_THROW_RANGE_UNITS);
    expect(throwRange(Gadget.Emp)).toBe(EMP_THROW_RANGE_UNITS);
    expect(throwRange(Gadget.Smoke)).toBe(SMOKE_THROW_RANGE_UNITS);
    for (const g of [Gadget.None, Gadget.Cutter, 5, 7]) expect(throwRange(g)).toBe(0);
  });
});

describe('throw validity', () => {
  it('range is measured centre to tile centre, edge inclusive', () => {
    const s = thrower();
    expect(canReach(s, Gadget.Decoy, 9, 4)).toBe(true); // exactly 6 tiles
    expect(canReach(s, Gadget.Decoy, 10, 4)).toBe(false);
    expect(canReach(s, Gadget.Decoy, 8, 7)).toBe(true); // d² = 34 tiles²
    expect(canReach(s, Gadget.Decoy, 9, 5)).toBe(false); // d² = 37 tiles²
    expect(canReach(s, Gadget.Smoke, 8, 4)).toBe(true); // exactly 5 tiles
    expect(canReach(s, Gadget.Smoke, 9, 4)).toBe(false);
    expect(canReach(s, Gadget.Emp, 9, 4)).toBe(false);
    // Range is from the player's centre, not their tile: (9, 4) is 5.6 tiles from x = 3.9 tiles,
    // and exactly 5 from the next tile's centre.
    s.player.x = centre(3) + 400;
    expect(canReach(s, Gadget.Smoke, 9, 4)).toBe(false);
    s.player.x = centre(4);
    expect(canReach(s, Gadget.Smoke, 9, 4)).toBe(true);
  });

  it('needs a clear throw line: walls, glass and closed doors in between stop it', () => {
    expect(canReach(thrower(row4('100001000000001')), Gadget.Decoy, 7, 4)).toBe(false); // wall
    expect(canReach(thrower(row4('100002000000001')), Gadget.Decoy, 7, 4)).toBe(false); // glass
    expect(canReach(thrower(row4('100003000000001')), Gadget.Decoy, 7, 4)).toBe(false); // door
    expect(canReach(thrower(row4('100008000000001')), Gadget.Decoy, 7, 4)).toBe(false); // vault
    const opened = thrower(row4('100003000000001'));
    const tiles = opened.tiles[0];
    if (tiles !== undefined) tiles[4 * 15 + 5] = Tile.OpenDoor;
    expect(canReach(opened, Gadget.Decoy, 7, 4)).toBe(true);
  });

  it('needs a walkable target tile on the map', () => {
    const s = thrower(row4('100000010000001'));
    expect(canReach(s, Gadget.Decoy, 7, 4)).toBe(false); // wall
    expect(canReach(s, Gadget.Decoy, 3, 0)).toBe(false); // outer wall
    expect(canReach(s, Gadget.Decoy, 200, 200)).toBe(false); // off the floor
    expect(canReach(s, Gadget.Decoy, 3, 4)).toBe(true); // at the player's feet
  });

  it('needs a charge', () => {
    const s = thrower();
    expect(canThrow(s, Gadget.Decoy, 5, 4)).toBe(true);
    s.player.charges[Gadget.Decoy] = 0;
    expect(canThrow(s, Gadget.Decoy, 5, 4)).toBe(false);
  });

  it('an invalid throw changes nothing at all and returns false', () => {
    const s = thrower(row4('100001000000001'));
    const before = hash(s);
    const events: SimEvent[] = [];
    for (const [g, x, y] of [
      [Gadget.Decoy, 7, 4], // behind a wall
      [Gadget.Decoy, 10, 4], // out of range
      [Gadget.Smoke, 5, 4], // a wall tile
      [Gadget.Emp, 200, 3], // off the map
      [Gadget.Cutter, 4, 4], // never thrown
    ] as const) {
      expect(throwGadget(s, g, x, y, events)).toBe(false);
    }
    expect(events).toEqual([]);
    expect(hash(s)).toBe(before);
  });

  it('in step, invalid targets, the cutter slot and unknown slots 5–7 consume nothing', () => {
    const s = thrower(row4('100001000000001'));
    const inputs = [
      fire(Gadget.Decoy, 7, 4),
      fire(Gadget.Emp, 9, 4),
      fire(Gadget.Smoke, 5, 4),
      fire(Gadget.Cutter, 4, 4),
      (5 << 7) | (4 << 10) | (4 << 18),
      (7 << 7) | (4 << 10) | (4 << 18),
    ];
    for (const input of inputs) expect(step(s, input)).toEqual([]);
    expect(s.player.charges).toEqual([0, 2, 1, 2, 2]);
    expect(s.decoys).toEqual([]);
    expect(s.smoke).toEqual([]);
  });

  it('every tick the slot is set throws again, until the charges run out', () => {
    const s = thrower();
    const events = run(s, fire(Gadget.Decoy, 5, 4), 4);
    expect(events.filter((e) => e.type === 'gadget')).toHaveLength(GADGET_CHARGES.decoy);
    expect(s.player.charges[Gadget.Decoy]).toBe(0);
    expect(s.decoys).toHaveLength(2);
  });

  it('only targets the player’s floor', () => {
    const s = thrower();
    step(s, fire(Gadget.Smoke, 5, 4));
    expect(s.smoke).toEqual([{ floor: 0, x: 5, y: 4, ticks: expect.any(Number) as number }]);
    placePlayer(s, 1, 3, 4);
    step(s, fire(Gadget.Smoke, 5, 4));
    expect(s.smoke.map((c) => c.floor)).toEqual([0, 1]);
  });
});

describe('decoy radio', () => {
  it('lands with a gadget event, uses a charge and beeps on the same tick', () => {
    const s = thrower();
    expect(step(s, fire(Gadget.Decoy, 7, 4))).toEqual([
      { type: 'gadget', gadget: Gadget.Decoy, floor: 0, x: 7, y: 4 },
      { type: 'noise', floor: 0, x: centre(7), y: centre(4), radius: NOISE_DECOY_RADIUS_UNITS },
    ]);
    expect(s.player.charges[Gadget.Decoy]).toBe(GADGET_CHARGES.decoy - 1);
    expect(s.decoys).toEqual([{ floor: 0, x: 7, y: 4, ticks: DECOY_NOISE_TICKS }]);
  });

  it(`beeps every ${NOISE_DECOY_INTERVAL_TICKS} ticks for ${DECOY_NOISE_TICKS} ticks, then is gone`, () => {
    const s = thrower();
    const noiseTicks: number[] = [];
    for (let t = 0; t < 200; t++) {
      const events = step(s, t === 0 ? fire(Gadget.Decoy, 7, 4) : STILL);
      if (events.some((e) => e.type === 'noise')) noiseTicks.push(t);
      if (t === DECOY_NOISE_TICKS - 1) expect(s.decoys).toHaveLength(1);
      if (t === DECOY_NOISE_TICKS) expect(s.decoys).toEqual([]);
    }
    expect(noiseTicks).toEqual([0, 30, 60, 90, 120]);
  });

  it('sends a guard in earshot to investigate the decoy, not the player', () => {
    // Guard at (12, 7) facing east, away from the player; d² to the decoy at (9, 4) is 18 tiles²,
    // inside the 6-tile radius.
    const s = thrower(OPEN_ROOM, [{ id: 'g', floor: 0, patrol: [[12, 7]], facing: 0 }]);
    step(s, fire(Gadget.Decoy, 9, 4));
    expect(guardAt(s)).toMatchObject({
      mode: GuardMode.Investigate,
      targetX: centre(9),
      targetY: centre(4),
    });
  });

  it('two decoys beep independently', () => {
    const s = thrower();
    step(s, fire(Gadget.Decoy, 7, 4));
    const events = run(s, STILL, 9);
    step(s, fire(Gadget.Decoy, 3, 7));
    expect(s.decoys.map((d) => d.ticks)).toEqual([DECOY_NOISE_TICKS - 10, DECOY_NOISE_TICKS]);
    expect(events.filter((e) => e.type === 'noise')).toEqual([]);
  });
});
