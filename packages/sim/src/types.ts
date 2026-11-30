// Core sim types (docs/spec-sim.md). Conventions:
// - Positions are sub-tile units (1 tile = SUB = 1000); tile coordinates are whole tiles.
// - Angles are whole degrees 0–359: 0 = +x (east), 90 = +y (south, screen down),
//   so a facing d points along (COS[d], SIN[d]).
// - Mutable state holds only integers and booleans; enums are numeric codes so hash() is simple.
//   Other entities are referenced by their index in the Building arrays.
import type { Rng } from './rng';

// ── Building format (output of the Tiled converter) ──────────────────────────

/**
 * Tile codes. 0–8 and 10 come from building JSON; OpenDoor exists only in RunState.tiles.
 * Cover is furniture (desks, shelves, crates, parked cars): solid and blocks sight like a wall;
 * which model stands there is the building's `decor`, which the sim ignores.
 */
export const Tile = {
  Floor: 0,
  Wall: 1,
  Glass: 2,
  Door: 3,
  RedDoor: 4,
  BlueDoor: 5,
  StairsUp: 6,
  StairsDown: 7,
  VaultWall: 8,
  OpenDoor: 9,
  Cover: 10,
} as const;
export type TileCode = (typeof Tile)[keyof typeof Tile];

export type LootType = 'cash' | 'bonds' | 'gold';
export type KeycardColor = 'red' | 'blue';
export type ExitType = 'van' | 'heli' | 'boat';

export type Floor = { width: number; height: number; tiles: number[] }; // row-major

/**
 * A furnishing for the renderer: a model kind (packages/shared/src/decor.ts) on a tile, turned
 * rot degrees (0, 90, 180 or 270). The sim only checks the coordinates; Cover tiles carry the
 * rules.
 */
export type Decor = { kind: string; floor: number; x: number; y: number; rot: number };

export type Building = {
  id: string;
  name: string;
  version: number;
  floors: Floor[]; // index 0 = ground
  unlockDay: number[]; // per floor: 0=Mon, 1=Tue, 2=Wed; getaway routes on 3=Thu
  entries: { name: string; floor: number; x: number; y: number }[]; // 2 per building
  guards: { id: string; floor: number; patrol: [number, number][]; facing: number }[];
  cameras: {
    floor: number;
    x: number;
    y: number;
    angleMin: number;
    angleMax: number;
    period: number;
  }[];
  keycards: { color: KeycardColor; floor: number; x: number; y: number }[];
  loot: { type: LootType; floor: number; x: number; y: number; inVault: boolean }[];
  vault: { floor: number; doorX: number; doorY: number; code: [number, number, number] };
  exits: { type: ExitType; floor: number; x: number; y: number }[];
  policeSpawns: { floor: number; x: number; y: number }[];
  decor?: Decor[]; // optional: older buildings and test fixtures have none
};

// ── Run options ──────────────────────────────────────────────────────────────

export type RunMode = 'rookie' | 'dry' | 'ranked';

export type CreateOpts = {
  seed: number;
  entry: number; // index into Building.entries
  unlockedFloors: number; // floors with index < unlockedFloors are open; the rest are walls
  mode: RunMode;
};

// ── Numeric codes used in state ──────────────────────────────────────────────

export const GuardMode = {
  Patrol: 0,
  Suspicious: 1,
  Investigate: 2,
  Alert: 3,
  Search: 4,
} as const;
export type GuardModeCode = (typeof GuardMode)[keyof typeof GuardMode];

/** Move direction in the packed input (0 = none), clockwise from north (north = −y). */
export const Dir = { None: 0, N: 1, NE: 2, E: 3, SE: 4, S: 5, SW: 6, W: 7, NW: 8 } as const;
export type DirCode = (typeof Dir)[keyof typeof Dir];

/** Gadget slot in the packed input (0 = none). Also indexes PlayerState.charges. */
export const Gadget = { None: 0, Decoy: 1, Emp: 2, Smoke: 3, Cutter: 4 } as const;
export type GadgetCode = (typeof Gadget)[keyof typeof Gadget];

/** How the player moved on the last tick (drives footstep noise). */
export const Gait = { Still: 0, Sneak: 1, Walk: 2, Run: 3 } as const;
export type GaitCode = (typeof Gait)[keyof typeof Gait];

export const InteractKind = {
  None: 0,
  Door: 1,
  Keycard: 2,
  Loot: 3,
  Glass: 4,
  Lock: 5, // the vault lock: each press checks a ring
  Drill: 6,
} as const;
export type InteractKindCode = (typeof InteractKind)[keyof typeof InteractKind];

export const RunStatus = { Running: 0, Escaped: 1, Caught: 2 } as const;
export type RunStatusCode = (typeof RunStatus)[keyof typeof RunStatus];

// ── Run state (mutated in place by step) ─────────────────────────────────────

/** Hold-to-interact progress. index = keycard/loot index, or tile index (y × width + x). */
export type InteractState = { kind: InteractKindCode; index: number; ticks: number };

export type PlayerState = {
  floor: number;
  x: number;
  y: number;
  facing: number;
  gait: GaitCode;
  noiseTicks: number; // ticks until the next footstep noise
  carried: number[]; // loot indices in pickup order
  carryHalfUnits: number;
  carriedValue: number; // thousands of dollars
  keycards: { red: boolean; blue: boolean };
  charges: number[]; // indexed by GadgetCode; index 0 unused
  interact: InteractState;
};

export type GuardState = {
  floor: number;
  x: number;
  y: number;
  facing: number;
  mode: GuardModeCode;
  suspicion: number; // 0–SUSPICION_MAX
  patrolIndex: number; // next waypoint in Building.guards[i].patrol
  path: number[]; // BFS path as tile indices (investigate, chase, search)
  pathIndex: number;
  timer: number; // ticks left in the current look-around / lost-sight / search phase
  targetX: number; // investigate or search target, units
  targetY: number;
  alertHeatAdded: boolean; // the once-per-guard Heat +20 has been applied
};

export type CameraState = {
  angle: number; // current sweep angle
  spotTicks: number; // consecutive ticks the player has been visible
  disabledTicks: number; // EMP time left
};

/** A timed area effect centred on a tile: smoke cloud or decoy radio. */
export type TimedTileEffect = { floor: number; x: number; y: number; ticks: number };

export type VaultState = {
  reached: boolean;
  open: boolean;
  stage: number; // lock rings solved, 0–3
  ring: number; // degrees the current ring has turned clockwise from its start, 0–359
  lockoutTicks: number;
  drillTicks: number; // drill time left; 0 = not drilling
};

export type PoliceUnit = {
  floor: number;
  x: number;
  y: number;
  facing: number;
  path: number[]; // BFS path as tile indices on the unit's floor
  pathIndex: number;
};

export type PoliceState = {
  clock: number; // ticks until units spawn; −1 = clock not started, 0 once spawned
  spawned: boolean;
  units: PoliceUnit[];
};

export type LossReason = 'caught' | 'clean-missed';

export type Splits = {
  vaultReached: number | null; // tick
  vaultOpen: number | null;
  lastLoot: number | null;
  end: number | null;
  leftInVault: number; // thousands of dollars not taken from the vault
  lossReason: LossReason | null; // tick cap counts as caught
};

export type RunState = {
  building: Building; // read-only reference; hash() covers it by id and version
  opts: CreateOpts;
  tick: number;
  rng: Rng;
  status: RunStatusCode;
  tiles: number[][]; // per-floor mutable copy of Floor.tiles (doors opened, glass cut)
  player: PlayerState;
  guards: GuardState[]; // same order as Building.guards
  cameras: CameraState[]; // same order as Building.cameras
  keycardTaken: boolean[];
  lootTaken: boolean[];
  smoke: TimedTileEffect[];
  decoys: TimedTileEffect[];
  vault: VaultState;
  heat: number; // 0–HEAT_MAX
  heatTicks: number; // ticks of ALERT time toward the next ongoing Heat increment
  clean: boolean; // no ALERT and no camera alarm so far
  police: PoliceState;
  splits: Splits;
};

// ── Render snapshot (getView) ────────────────────────────────────────────────

export type ConeView = { range: number; halfAngle: number }; // units, degrees

export type RunView = {
  tick: number;
  status: RunStatusCode;
  player: {
    floor: number;
    x: number;
    y: number;
    facing: number;
    gait: GaitCode;
    carryHalfUnits: number;
    carriedValue: number;
    keycards: { red: boolean; blue: boolean };
    charges: number[];
    interact: { kind: InteractKindCode; progress: number; total: number };
  };
  guards: {
    floor: number;
    x: number;
    y: number;
    facing: number;
    mode: GuardModeCode;
    suspicion: number;
    cone: ConeView;
  }[];
  cameras: {
    floor: number;
    x: number;
    y: number;
    angle: number;
    disabled: boolean;
    cone: ConeView;
  }[];
  tileChanges: { floor: number; x: number; y: number; tile: number }[]; // vs the building JSON
  keycardTaken: boolean[];
  lootTaken: boolean[];
  smoke: TimedTileEffect[];
  decoys: TimedTileEffect[];
  vault: {
    open: boolean;
    stage: number; // rings solved, 0–3
    ring: number; // current ring's turn in degrees, clockwise from its start
    spin: number; // signed degrees it turns next tick (0 while it stands still)
    arc: number; // centre of its green arc, degrees round the ring
    halfArc: number; // green arc half-width, degrees
    lockoutTicks: number;
    drillTicks: number;
  };
  heat: number;
  clean: boolean;
  policeClock: number | null; // ticks left, null before the clock starts
  police: { floor: number; x: number; y: number; facing: number }[];
};

// ── Events (drive sound and UI; never feed back into the sim) ────────────────

export type SimEvent =
  | { type: 'footstep'; floor: number; x: number; y: number; gait: GaitCode }
  | { type: 'noise'; floor: number; x: number; y: number; radius: number }
  | { type: 'door-open'; floor: number; x: number; y: number }
  | { type: 'glass-cut'; floor: number; x: number; y: number }
  | { type: 'keycard'; index: number; color: KeycardColor }
  | { type: 'loot'; index: number; lootType: LootType; value: number }
  | { type: 'interact-cancel'; kind: InteractKindCode }
  | { type: 'gadget'; gadget: GadgetCode; floor: number; x: number; y: number }
  | { type: 'guard-mode'; guard: number; mode: GuardModeCode }
  | { type: 'camera-alarm'; camera: number }
  | { type: 'heat'; heat: number; delta: number }
  | { type: 'lock-check'; stage: number; hit: boolean } // stage = the ring pressed, 0–2
  | { type: 'drill-start' }
  | { type: 'vault-reached' }
  | { type: 'vault-open' }
  | { type: 'police-clock'; ticks: number }
  | { type: 'police-spawn'; count: number }
  | { type: 'escaped'; exit: number }
  | { type: 'caught'; by: 'guard' | 'police' | 'time' };
