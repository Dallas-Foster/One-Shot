// Cover tiles (furniture) and building decor: solid, block sight, block guard paths, and the
// decor list is validated for coordinates and rotation only.
import { describe, expect, it } from 'vitest';
import { createGrid, isJsonTile, isSolid, validateBuilding } from '../src/building';
import { lineOfSight } from '../src/los';
import { movePlayer, type Mover } from '../src/movement';
import { findPath } from '../src/path';
import { Dir, Tile, type Building } from '../src/types';
import { centre, rowsBuilding, tinyBuilding } from './helpers';

/** A 7×3 room with a cover tile at (3, 1): '1111111' / '1000001' / '1111111'. */
function coverRoom(): Building {
  const b = rowsBuilding([['1111111', '1000001', '1000001', '1111111']]);
  const f = b.floors[0];
  if (f === undefined) throw new Error('no floor');
  f.tiles[1 * f.width + 3] = Tile.Cover;
  return b;
}

describe('Cover tile', () => {
  it('is a building JSON tile; the runtime open door is not', () => {
    expect(isJsonTile(Tile.Cover)).toBe(true);
    expect(isJsonTile(Tile.OpenDoor)).toBe(false);
    expect(isJsonTile(11)).toBe(false);
  });

  it('is solid', () => {
    expect(isSolid(Tile.Cover)).toBe(true);
  });

  it('blocks sight across it', () => {
    const g = createGrid(coverRoom(), 1);
    expect(lineOfSight(g, 0, 1, 1, 5, 1)).toBe(false);
    expect(lineOfSight(g, 0, 1, 2, 5, 2)).toBe(true);
  });

  it('makes guards path round it', () => {
    const g = createGrid(coverRoom(), 1);
    const p = findPath(g, 0, 1, 1, 5, 1);
    expect(p).not.toBeNull();
    expect(p?.includes(1 * 7 + 3)).toBe(false); // tile indices: y × width + x
  });

  it('stops the player walking into it', () => {
    const g = createGrid(coverRoom(), 1);
    const m: Mover = {
      floor: 0,
      x: centre(2),
      y: centre(1),
      facing: 0,
      gait: 0,
      carryHalfUnits: 0,
    };
    for (let i = 0; i < 60; i++) movePlayer(g, m, { dir: Dir.E, sneak: false, run: false });
    expect(m.x).toBeLessThan(3 * 1000);
  });
});

describe('decor validation', () => {
  it('accepts decor on any tile with a quarter-turn rotation', () => {
    const b = tinyBuilding();
    b.floors[0]!.tiles[1 * 12 + 9] = Tile.Cover;
    b.decor = [
      { kind: 'desk', floor: 0, x: 9, y: 1, rot: 90 },
      { kind: 'bin', floor: 1, x: 1, y: 1, rot: 0 },
    ];
    expect(validateBuilding(b)).toEqual([]);
  });

  it('rejects an empty kind, an odd rotation and a tile off the floor', () => {
    const b = tinyBuilding();
    b.decor = [
      { kind: '', floor: 0, x: 1, y: 1, rot: 0 },
      { kind: 'desk', floor: 0, x: 1, y: 1, rot: 45 },
      { kind: 'desk', floor: 0, x: 40, y: 1, rot: 0 },
    ];
    expect(validateBuilding(b)).toEqual([
      'decor[0]: kind is empty',
      'decor[1]: rot must be 0, 90, 180 or 270, got 45',
      'decor[2]: (40, 1) is outside floor 0',
    ]);
  });
});
