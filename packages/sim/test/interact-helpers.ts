// Helpers for interaction tests: small single-floor runs with doors, keycards, loot and exits.
import { createRun } from '../src/run';
import type { Building, LootType, RunState } from '../src/types';
import { rowsBuilding } from './helpers';

/** A 9×5 walled room, open inside. */
export const ROOM: readonly string[] = [
  '111111111',
  '100000001',
  '100000001',
  '100000001',
  '111111111',
];

/**
 * A one-floor run drawn as rows. The player starts on the centre of `entry`; extra Building fields
 * (keycards, loot, exits, guards) come from `patch`.
 */
export function interactRun(
  rows: readonly string[],
  entry: [number, number],
  patch: Partial<Building> = {},
): RunState {
  const b = rowsBuilding([rows.slice()]);
  b.entries = [{ name: 'E', floor: 0, x: entry[0], y: entry[1] }];
  Object.assign(b, patch);
  return createRun(b, { seed: 1, entry: 0, unlockedFloors: 1, mode: 'dry' });
}

/** ROOM with the given loot all on the player's tile (3, 2), in array order. */
export function lootRun(types: readonly LootType[], inVault = false): RunState {
  return interactRun(ROOM, [3, 2], {
    loot: types.map((type) => ({ type, floor: 0, x: 3, y: 2, inVault })),
  });
}
