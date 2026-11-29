// Shared test helpers: fixture loading and quick grids drawn as strings.
import { createGrid } from '../src/building';
import { SUB } from '../src/constants';
import { packInput, type Input } from '../src/inputs';
import { createRun } from '../src/run';
import { step } from '../src/step';
import type { Building, GuardState, RunState, SimEvent } from '../src/types';
import tinyJson from './fixtures/tiny-building.json';

/** A fresh deep copy of the tiny 12×8 two-floor building, safe to mutate. */
export function tinyBuilding(): Building {
  return JSON.parse(JSON.stringify(tinyJson)) as Building;
}

/**
 * Building with only floors, drawn as rows of tile-code digits, e.g. ['111', '101', '111'].
 * Other fields are empty stubs: good for movement tests, not for validateBuilding.
 */
export function rowsBuilding(floors: string[][]): Building {
  return {
    id: 'rows',
    name: 'Rows',
    version: 1,
    floors: floors.map((rows) => ({
      width: rows[0]?.length ?? 0,
      height: rows.length,
      tiles: rows.flatMap((row) => [...row].map(Number)),
    })),
    unlockDay: floors.map(() => 0),
    entries: [],
    guards: [],
    cameras: [],
    keycards: [],
    loot: [],
    vault: { floor: 0, doorX: 0, doorY: 0, code: [0, 0, 0] },
    exits: [],
    policeSpawns: [],
  };
}

export function rowsGrid(floors: string[][], unlockedFloors = floors.length) {
  return createGrid(rowsBuilding(floors), unlockedFloors);
}

/** Unit coordinate of a tile's centre. */
export function centre(t: number): number {
  return t * SUB + Math.trunc(SUB / 2);
}

/** A 15×9 walled room, open inside. */
export const OPEN_ROOM: readonly string[] = [
  '111111111111111',
  ...Array.from({ length: 7 }, () => '100000000000001'),
  '111111111111111',
];

/** Packed input from a partial Input (everything else off). */
export function inputOf(i: Partial<Input> = {}): number {
  return packInput({
    dir: 0,
    sneak: false,
    run: false,
    interact: false,
    gadget: 0,
    targetX: 0,
    targetY: 0,
    ...i,
  });
}

/**
 * A run on floor 0 drawn as rows, with the given guards and cameras. The player starts out of the
 * way on floor 1 (an empty open room) at (13, 1); move them with placePlayer.
 */
export function guardRun(
  rows: readonly string[],
  guards: Building['guards'],
  cameras: Building['cameras'] = [],
): RunState {
  const b = rowsBuilding([rows.slice(), OPEN_ROOM.slice()]);
  b.entries = [{ name: 'E', floor: 1, x: 13, y: 1 }];
  b.guards = guards;
  b.cameras = cameras;
  return createRun(b, { seed: 1, entry: 0, unlockedFloors: 2, mode: 'dry' });
}

/** Put the player on a tile centre. */
export function placePlayer(s: RunState, floor: number, tx: number, ty: number): void {
  s.player.floor = floor;
  s.player.x = centre(tx);
  s.player.y = centre(ty);
}

export function guardAt(s: RunState, i = 0): GuardState {
  const g = s.guards[i];
  if (g === undefined) throw new Error(`no guard ${i}`);
  return g;
}

/** Step n times with one input, collecting every event. */
export function run(s: RunState, input: number, n: number): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < n; i++) out.push(...step(s, input));
  return out;
}
