// Shared test helpers: fixture loading and quick grids drawn as strings.
import { createGrid } from '../src/building';
import { SUB } from '../src/constants';
import type { Building } from '../src/types';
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
