// createRun: the initial RunState for a building, seed, entry and day (docs/spec-sim.md, Public API).
import { assertValidBuilding, copyTiles } from './building';
import { GADGET_CHARGES, SUB } from './constants';
import { createRng } from './rng';
import {
  Gadget,
  Gait,
  GuardMode,
  InteractKind,
  RunStatus,
  type Building,
  type CreateOpts,
  type RunState,
} from './types';

const MODES: readonly string[] = ['rookie', 'dry', 'ranked'];

/** Unit coordinate of the centre of tile t. */
export function tileCentre(t: number): number {
  return t * SUB + Math.trunc(SUB / 2);
}

/** Starting gadget charges, indexed by Gadget code (index 0 unused). */
export function startingCharges(): number[] {
  const c = [0, 0, 0, 0, 0];
  c[Gadget.Decoy] = GADGET_CHARGES.decoy;
  c[Gadget.Emp] = GADGET_CHARGES.emp;
  c[Gadget.Smoke] = GADGET_CHARGES.smoke;
  c[Gadget.Cutter] = GADGET_CHARGES.cutter;
  return c;
}

/** Throws if the options do not fit the building. */
export function assertValidOpts(b: Building, o: CreateOpts): void {
  if (!Number.isInteger(o.seed)) throw new RangeError(`seed must be an integer, got ${o.seed}`);
  if (!MODES.includes(o.mode)) throw new RangeError(`unknown mode ${String(o.mode)}`);
  const floors = b.floors.length;
  if (!Number.isInteger(o.unlockedFloors) || o.unlockedFloors < 1 || o.unlockedFloors > floors) {
    throw new RangeError(`unlockedFloors must be 1–${floors}, got ${o.unlockedFloors}`);
  }
  const e = Number.isInteger(o.entry) ? b.entries[o.entry] : undefined;
  if (e === undefined) throw new RangeError(`entry ${o.entry} does not exist`);
  if (e.floor >= o.unlockedFloors) throw new RangeError(`entry ${o.entry} is on a locked floor`);
}

/**
 * New run. Validates the building and options, then builds every state field.
 * The building is referenced, not copied: the sim never mutates it (doors live in state.tiles).
 */
export function createRun(b: Building, o: CreateOpts): RunState {
  assertValidBuilding(b);
  assertValidOpts(b, o);
  const entry = b.entries[o.entry];
  if (entry === undefined) throw new RangeError(`entry ${o.entry} does not exist`);

  return {
    building: b,
    opts: { seed: o.seed, entry: o.entry, unlockedFloors: o.unlockedFloors, mode: o.mode },
    tick: 0,
    rng: createRng(o.seed),
    status: RunStatus.Running,
    tiles: copyTiles(b),
    player: {
      floor: entry.floor,
      x: tileCentre(entry.x),
      y: tileCentre(entry.y),
      facing: 0,
      gait: Gait.Still,
      noiseTicks: 0,
      carried: [],
      carryHalfUnits: 0,
      carriedValue: 0,
      keycards: { red: false, blue: false },
      charges: startingCharges(),
      interact: { kind: InteractKind.None, index: 0, ticks: 0 },
    },
    guards: b.guards.map((g) => {
      const [x, y] = g.patrol[0] ?? [0, 0];
      return {
        floor: g.floor,
        x: tileCentre(x),
        y: tileCentre(y),
        facing: g.facing,
        mode: GuardMode.Patrol,
        suspicion: 0,
        patrolIndex: g.patrol.length > 1 ? 1 : 0,
        path: [],
        pathIndex: 0,
        timer: 0,
        targetX: 0,
        targetY: 0,
        alertHeatAdded: false,
      };
    }),
    cameras: b.cameras.map((c) => ({ angle: c.angleMin, spotTicks: 0, disabledTicks: 0 })),
    keycardTaken: b.keycards.map(() => false),
    lootTaken: b.loot.map(() => false),
    smoke: [],
    decoys: [],
    vault: {
      reached: false,
      open: false,
      stage: 0,
      dial: 0,
      dialDir: 1,
      dialTicks: 0,
      lockoutTicks: 0,
      drillTicks: 0,
    },
    heat: 0,
    heatTicks: 0,
    clean: true,
    police: { clock: -1, spawned: false, units: [] },
    splits: {
      vaultReached: null,
      vaultOpen: null,
      lastLoot: null,
      end: null,
      leftInVault: 0,
      lossReason: null,
    },
  };
}
