import { describe, expect, it } from 'vitest';
import {
  assertValidBuilding,
  circleFits,
  copyTiles,
  createGrid,
  floorDiv,
  isFloorUnlocked,
  isSolid,
  tileAt,
  toTile,
  validateBuilding,
} from '../src/building';
import { PLAYER_RADIUS_UNITS } from '../src/constants';
import { Tile } from '../src/types';
import { centre, rowsGrid, tinyBuilding } from './helpers';

const R = PLAYER_RADIUS_UNITS;

describe('validateBuilding', () => {
  it('accepts the tiny fixture', () => {
    expect(validateBuilding(tinyBuilding())).toEqual([]);
    expect(() => assertValidBuilding(tinyBuilding())).not.toThrow();
  });

  it('rejects a tile array that does not match the floor size', () => {
    const b = tinyBuilding();
    b.floors[0]?.tiles.pop();
    expect(validateBuilding(b)).toEqual(['floor 0: 95 tiles for 12×8']);
  });

  it('rejects unknown tile codes, including the runtime-only open door', () => {
    const b = tinyBuilding();
    b.floors[0]!.tiles[13] = Tile.OpenDoor;
    expect(validateBuilding(b)).toEqual(['floor 0: tile (1, 1) has bad code 9']);
  });

  it('rejects stairs without a matching partner on the next floor', () => {
    const b = tinyBuilding();
    b.floors[1]!.tiles[5 * 12 + 10] = Tile.Floor;
    expect(validateBuilding(b)).toEqual([
      'floor 0: stairs up at (10, 5) have no matching stairs down on floor 1',
    ]);
  });

  it('rejects stairs leading off the top of the building', () => {
    const b = tinyBuilding();
    b.floors[1]!.tiles[4 * 12 + 1] = Tile.StairsUp;
    expect(validateBuilding(b)).toEqual([
      'floor 1: stairs up at (1, 4) lead to a floor that does not exist',
    ]);
  });

  it('rejects entities in walls, off the map or on missing floors', () => {
    const b = tinyBuilding();
    b.entries[0] = { name: 'Front', floor: 0, x: 0, y: 0 };
    b.keycards[0] = { color: 'red', floor: 0, x: 12, y: 3 };
    b.exits[0] = { type: 'van', floor: 2, x: 1, y: 1 };
    expect(validateBuilding(b)).toEqual([
      'entries[0]: (0, 0) on floor 0 is not walkable',
      'keycards[0]: (12, 3) is outside floor 0',
      'exits[0]: floor 2 does not exist',
    ]);
  });

  it('rejects bad unlock days, vault codes, angles and camera periods', () => {
    const b = tinyBuilding();
    b.unlockDay = [0, 3];
    b.vault.code = [12, 100, 83];
    b.guards[0]!.facing = 360;
    b.cameras[0]!.period = 0;
    expect(validateBuilding(b)).toEqual([
      'unlockDay[1] must be 0–2, got 3',
      'guards[0].facing must be 0–359, got 360',
      'cameras[0]: period must be ≥ 1, got 0',
      'vault code[1] must be 0–99, got 100',
    ]);
  });

  it('assertValidBuilding throws with every problem listed', () => {
    const b = tinyBuilding();
    b.unlockDay = [0];
    b.entries = [];
    expect(() => assertValidBuilding(b)).toThrow(
      'Invalid building tiny:\n- unlockDay has 1 entries for 2 floors\n- building has no entries',
    );
  });
});

describe('tileAt', () => {
  const g = createGrid(tinyBuilding(), 2);

  it('reads row-major tiles by floor, x and y', () => {
    expect(tileAt(g, 0, 1, 1)).toBe(Tile.Floor);
    expect(tileAt(g, 0, 5, 3)).toBe(Tile.Door);
    expect(tileAt(g, 0, 6, 5)).toBe(Tile.Glass);
    expect(tileAt(g, 0, 10, 5)).toBe(Tile.StairsUp);
    expect(tileAt(g, 1, 10, 5)).toBe(Tile.StairsDown);
    expect(tileAt(g, 1, 8, 2)).toBe(Tile.RedDoor);
    expect(tileAt(g, 1, 2, 5)).toBe(Tile.BlueDoor);
    expect(tileAt(g, 1, 5, 3)).toBe(Tile.VaultWall);
  });

  it('reads anything outside the map as wall', () => {
    expect(tileAt(g, 0, -1, 1)).toBe(Tile.Wall);
    expect(tileAt(g, 0, 1, -1)).toBe(Tile.Wall);
    expect(tileAt(g, 0, 12, 1)).toBe(Tile.Wall);
    expect(tileAt(g, 0, 1, 8)).toBe(Tile.Wall);
    expect(tileAt(g, 2, 1, 1)).toBe(Tile.Wall);
    expect(tileAt(g, -1, 1, 1)).toBe(Tile.Wall);
  });

  it('reads every tile of a locked floor as wall', () => {
    const locked = createGrid(tinyBuilding(), 1);
    expect(isFloorUnlocked(locked, 0)).toBe(true);
    expect(isFloorUnlocked(locked, 1)).toBe(false);
    expect(tileAt(locked, 0, 1, 1)).toBe(Tile.Floor);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 12; x++) expect(tileAt(locked, 1, x, y)).toBe(Tile.Wall);
    }
  });

  it('reads the run copy of the tiles, not the building JSON', () => {
    const b = tinyBuilding();
    const grid = createGrid(b, 2);
    grid.tiles[0]![3 * 12 + 5] = Tile.OpenDoor;
    expect(tileAt(grid, 0, 5, 3)).toBe(Tile.OpenDoor);
    expect(b.floors[0]?.tiles[3 * 12 + 5]).toBe(Tile.Door);
  });
});

describe('grid helpers', () => {
  it('isSolid: only floor, open doors and stairs are walkable', () => {
    const walkable = Object.values(Tile).filter((t) => !isSolid(t));
    expect(walkable).toEqual([Tile.Floor, Tile.StairsUp, Tile.StairsDown, Tile.OpenDoor]);
  });

  it('copyTiles returns independent arrays', () => {
    const b = tinyBuilding();
    const tiles = copyTiles(b);
    expect(tiles).toEqual(b.floors.map((f) => f.tiles));
    expect(tiles[0]).not.toBe(b.floors[0]?.tiles);
  });

  it('floorDiv and toTile round toward −∞', () => {
    expect(floorDiv(7, 2)).toBe(3);
    expect(floorDiv(-7, 2)).toBe(-4);
    expect(floorDiv(-8, 2)).toBe(-4);
    expect(floorDiv(0, 5)).toBe(0);
    expect(toTile(999)).toBe(0);
    expect(toTile(1000)).toBe(1);
    expect(toTile(-1)).toBe(-1);
  });

  it('circleFits: touching a wall is allowed, overlapping is not', () => {
    const g = rowsGrid([['111', '101', '111']]);
    expect(circleFits(g, 0, centre(1), centre(1), R)).toBe(true);
    expect(circleFits(g, 0, 1000 + R, centre(1), R)).toBe(true);
    expect(circleFits(g, 0, 1000 + R - 1, centre(1), R)).toBe(false);
    expect(circleFits(g, 0, 1000 + R, 1000 + R, R)).toBe(true);
  });

  it('circleFits: corners are round', () => {
    // Wall tile (1,1) only; its top-left corner is at (1000, 1000).
    const g = rowsGrid([['000', '010', '000']]);
    // 212² + 212² = 89 888 < 300²: overlaps. 213² + 213² = 90 738 ≥ 300²: clear.
    expect(circleFits(g, 0, 1000 - 212, 1000 - 212, R)).toBe(false);
    expect(circleFits(g, 0, 1000 - 213, 1000 - 213, R)).toBe(true);
  });
});
