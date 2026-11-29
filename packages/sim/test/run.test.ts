import { describe, expect, it } from 'vitest';
import { GADGET_CHARGES } from '../src/constants';
import { createRng } from '../src/rng';
import { assertValidOpts, createRun, startingCharges, tileCentre } from '../src/run';
import { Gadget, GuardMode, RunStatus, type CreateOpts } from '../src/types';
import { centre, tinyBuilding } from './helpers';

const opts: CreateOpts = { seed: 42, entry: 0, unlockedFloors: 2, mode: 'dry' };

describe('createRun', () => {
  it('puts the player at the centre of the chosen entry tile', () => {
    const b = tinyBuilding();
    const s = createRun(b, opts);
    expect(s.player).toMatchObject({ floor: 0, x: centre(1), y: centre(1), carriedValue: 0 });
    const side = createRun(b, { ...opts, entry: 1 });
    expect(side.player).toMatchObject({ floor: 0, x: centre(8), y: centre(6) });
  });

  it('starts every system at rest', () => {
    const b = tinyBuilding();
    const s = createRun(b, opts);
    expect(s.tick).toBe(0);
    expect(s.status).toBe(RunStatus.Running);
    expect(s.rng).toEqual(createRng(42));
    expect(s.tiles).toEqual(b.floors.map((f) => f.tiles));
    expect(s.tiles[0]).not.toBe(b.floors[0]?.tiles); // a copy, so doors never touch the JSON
    expect(s.guards).toEqual([
      {
        floor: 0,
        x: centre(6),
        y: centre(1),
        facing: 0,
        mode: GuardMode.Patrol,
        suspicion: 0,
        patrolIndex: 1,
        path: [],
        pathIndex: 0,
        timer: 0,
        targetX: 0,
        targetY: 0,
        alertHeatAdded: false,
      },
    ]);
    expect(s.cameras).toEqual([{ angle: 90, spotTicks: 0, disabledTicks: 0 }]);
    expect(s.keycardTaken).toEqual([false, false]);
    expect(s.lootTaken).toEqual([false, false, false, false]);
    expect(s.heat).toBe(0);
    expect(s.clean).toBe(true);
    expect(s.police).toEqual({ clock: -1, spawned: false, units: [] });
    expect(s.vault).toMatchObject({ open: false, stage: 0, dialDir: 1 });
    expect(s.splits).toEqual({
      vaultReached: null,
      vaultOpen: null,
      lastLoot: null,
      end: null,
      leftInVault: 0,
      lossReason: null,
    });
  });

  it('copies the options and gives each run its own mutable objects', () => {
    const b = tinyBuilding();
    const o = { ...opts };
    const a = createRun(b, o);
    const c = createRun(b, o);
    expect(a.opts).not.toBe(o);
    expect(a.player.charges).not.toBe(c.player.charges);
    expect(a.tiles[0]).not.toBe(c.tiles[0]);
  });

  it('starts with the spec gadget charges indexed by Gadget code', () => {
    const c = startingCharges();
    expect(c[0]).toBe(0);
    expect(c[Gadget.Decoy]).toBe(GADGET_CHARGES.decoy);
    expect(c[Gadget.Emp]).toBe(GADGET_CHARGES.emp);
    expect(c[Gadget.Smoke]).toBe(GADGET_CHARGES.smoke);
    expect(c[Gadget.Cutter]).toBe(GADGET_CHARGES.cutter);
  });

  it('tileCentre is the middle of a tile in units', () => {
    expect(tileCentre(0)).toBe(500);
    expect(tileCentre(3)).toBe(3500);
  });

  it('rejects bad options', () => {
    const b = tinyBuilding();
    expect(() => createRun(b, { ...opts, entry: 2 })).toThrow(/entry/);
    expect(() => createRun(b, { ...opts, entry: -1 })).toThrow(/entry/);
    expect(() => createRun(b, { ...opts, seed: 1.5 })).toThrow(/seed/);
    expect(() => createRun(b, { ...opts, unlockedFloors: 0 })).toThrow(/unlockedFloors/);
    expect(() => createRun(b, { ...opts, unlockedFloors: 3 })).toThrow(/unlockedFloors/);
    expect(() => createRun(b, { ...opts, mode: 'cheat' as CreateOpts['mode'] })).toThrow(/mode/);
  });

  it('rejects an entry on a locked floor and an invalid building', () => {
    const b = tinyBuilding();
    b.entries[1] = { name: 'Roof', floor: 1, x: 1, y: 1 };
    expect(() => assertValidOpts(b, { ...opts, entry: 1, unlockedFloors: 1 })).toThrow(/locked/);
    expect(() => createRun(b, { ...opts, entry: 1, unlockedFloors: 2 })).not.toThrow();
    const broken = tinyBuilding();
    broken.exits[0] = { type: 'van', floor: 0, x: 0, y: 0 }; // inside a wall
    expect(() => createRun(broken, opts)).toThrow(/Invalid building/);
  });
});
