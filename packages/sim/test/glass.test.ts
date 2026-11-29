// Glass cutter: hold interact 60 ticks next to glass; it becomes floor, uses a charge, noise 3.
import { describe, expect, it } from 'vitest';
import {
  GADGET_CHARGES,
  INTERACT_GLASS_TICKS,
  NOISE_GLASS_CUT_RADIUS_UNITS,
} from '../src/constants';
import { findTarget } from '../src/interact';
import { step } from '../src/step';
import { getView } from '../src/view';
import { Gadget, InteractKind, Tile, type RunState, type SimEvent } from '../src/types';
import { centre, inputOf, run } from './helpers';
import { interactRun } from './interact-helpers';

const HOLD = inputOf({ interact: true });
const STILL = inputOf();
const types = (events: SimEvent[]): string[] => events.map((e) => e.type);

/** Glass at (4, 1) and (4, 2) between two rooms; the player starts at (3, 1). */
const GLASS_WALL = ['111111111', '100020001', '100020001', '111111111'];
const glassRun = (): RunState => interactRun(GLASS_WALL, [3, 1]);
const tile = (s: RunState, x: number, y: number): number => s.tiles[0]?.[y * 9 + x] ?? -1;

describe('glass cutter', () => {
  it('glass next to the player is a target while a cutter charge is left', () => {
    const s = glassRun();
    expect(findTarget(s)).toEqual({ kind: InteractKind.Glass, index: 1 * 9 + 4 });
    s.player.charges[Gadget.Cutter] = 0;
    expect(findTarget(s)).toBeNull();
    expect(run(s, HOLD, 2 * INTERACT_GLASS_TICKS)).toEqual([]);
    expect(tile(s, 4, 1)).toBe(Tile.Glass);
  });

  it(`cuts after exactly ${INTERACT_GLASS_TICKS} held ticks: floor, a charge used, noise 3`, () => {
    const s = glassRun();
    expect(run(s, HOLD, INTERACT_GLASS_TICKS - 1)).toEqual([]);
    expect(getView(s).player.interact).toEqual({
      kind: InteractKind.Glass,
      progress: INTERACT_GLASS_TICKS - 1,
      total: INTERACT_GLASS_TICKS,
    });
    expect(tile(s, 4, 1)).toBe(Tile.Glass);
    expect(step(s, HOLD)).toEqual([
      { type: 'glass-cut', floor: 0, x: 4, y: 1 },
      {
        type: 'noise',
        floor: 0,
        x: centre(4),
        y: centre(1),
        radius: NOISE_GLASS_CUT_RADIUS_UNITS,
      },
    ]);
    expect(tile(s, 4, 1)).toBe(Tile.Floor);
    expect(s.player.charges[Gadget.Cutter]).toBe(GADGET_CHARGES.cutter - 1);
    expect(getView(s).tileChanges).toEqual([{ floor: 0, x: 4, y: 1, tile: Tile.Floor }]);
  });

  it('the cut tile can be walked through', () => {
    const s = glassRun();
    run(s, HOLD, INTERACT_GLASS_TICKS);
    run(s, inputOf({ dir: 3 }), 30); // east
    expect(s.player.x).toBeGreaterThan(centre(5));
  });

  it('releasing early cancels the cut and uses no charge', () => {
    const s = glassRun();
    run(s, HOLD, INTERACT_GLASS_TICKS - 1);
    expect(types(step(s, STILL))).toEqual(['interact-cancel']);
    expect(tile(s, 4, 1)).toBe(Tile.Glass);
    expect(s.player.charges[Gadget.Cutter]).toBe(GADGET_CHARGES.cutter);
    // Starting again needs the full time.
    run(s, HOLD, INTERACT_GLASS_TICKS - 1);
    expect(tile(s, 4, 1)).toBe(Tile.Glass);
  });

  it('each cut uses a charge; with none left, glass is no longer a target', () => {
    const s = glassRun();
    s.player.charges[Gadget.Cutter] = 1;
    run(s, HOLD, INTERACT_GLASS_TICKS);
    expect(s.player.charges[Gadget.Cutter]).toBe(0);
    s.player.y = centre(2); // next to the second pane at (4, 2)
    expect(findTarget(s)).toBeNull();
    run(s, HOLD, INTERACT_GLASS_TICKS);
    expect(tile(s, 4, 2)).toBe(Tile.Glass);
  });

  it('firing the cutter slot does nothing: it is not thrown', () => {
    const s = glassRun();
    const fire = inputOf({ gadget: Gadget.Cutter, targetX: 4, targetY: 1 });
    expect(run(s, fire, INTERACT_GLASS_TICKS)).toEqual([]);
    expect(tile(s, 4, 1)).toBe(Tile.Glass);
    expect(s.player.charges[Gadget.Cutter]).toBe(GADGET_CHARGES.cutter);
  });
});
