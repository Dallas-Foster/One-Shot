import { describe, expect, it } from 'vitest';
import { Tile } from '../../packages/sim/src/types';
import { explore, flood, isReached, vaultDoorReached } from '../tiled/reach';
import { checkBuilding } from '../tiled/validate';
import { smallBank, withTile } from './tiled-helpers';

describe('checkBuilding', () => {
  it('passes a building that meets every rule', () => {
    expect(checkBuilding(smallBank())).toEqual([]);
  });

  it('wants every floor open from Monday', () => {
    const b = smallBank();
    b.unlockDay = b.unlockDay.map((_, i) => i);
    expect(checkBuilding(b)).toEqual(
      b.unlockDay
        .slice(1)
        .map((d, i) => `floor ${i + 1} must open on Monday (unlockDay 0), has ${d}`),
    );
  });

  it('reports the sim structural errors first', () => {
    const b = smallBank({ entries: [{ name: 'In a wall', floor: 0, x: 0, y: 0 }] });
    expect(checkBuilding(b)).toEqual(['entries[0]: (0, 0) on floor 0 is not walkable']);
  });

  it('needs exactly two entries', () => {
    const one = smallBank({ entries: [{ name: 'West', floor: 0, x: 1, y: 1 }] });
    expect(checkBuilding(one)).toContain('needs exactly 2 entries, has 1');
  });

  it('needs at least two exits', () => {
    const b = smallBank({ exits: [{ type: 'van', floor: 0, x: 1, y: 4 }] });
    expect(checkBuilding(b)).toEqual(['needs at least 2 exits, has 1']);
  });

  it('lets the rookie job have one entry and one exit, but not none', () => {
    const one = {
      entries: [{ name: 'West', floor: 0, x: 1, y: 1 }],
      exits: [{ type: 'van' as const, floor: 0, x: 1, y: 4 }],
    };
    expect(checkBuilding(smallBank({ ...one, id: 'rookie' }))).toEqual([]);
    expect(checkBuilding(smallBank({ ...one, id: 'building-009' }))).toEqual([
      'needs exactly 2 entries, has 1',
      'needs at least 2 exits, has 1',
    ]);
    expect(checkBuilding(smallBank({ id: 'rookie', exits: [] }))).toEqual([
      'needs at least 1 exit, has 0',
    ]);
  });

  it('rejects a vault door with no walkable tile next to it', () => {
    const b = withTile(smallBank(), 1, 2, 4, Tile.Wall);
    const errors = checkBuilding(b);
    expect(errors).toContain('vault door (2, 3) on floor 1 is not reachable from entry "West"');
    expect(errors).toContain('vault door (2, 3) on floor 1 is not reachable from entry "East"');
  });

  it('checks reachability from every entry', () => {
    // Wall the east entry into its own corner of the ground floor.
    let b = withTile(smallBank(), 0, 7, 1, Tile.Wall);
    b = withTile(b, 0, 7, 2, Tile.Wall);
    b = withTile(b, 0, 8, 2, Tile.Wall);
    const errors = checkBuilding(b);
    expect(errors).toContain('vault door (2, 3) on floor 1 is not reachable from entry "East"');
    expect(errors.some((e) => e.includes('entry "West"'))).toBe(false);
  });

  it('rejects an exit nobody can reach, and does not count glass as a route', () => {
    const b = withTile(smallBank(), 0, 4, 3, Tile.Glass); // the only door downstairs is now glass
    const errors = checkBuilding(b);
    expect(errors).toContain('exits[0] (van) (1, 4) on floor 0 is not reachable from entry "West"');
    expect(errors).toContain(
      'exits[1] (heli) (8, 1) on floor 1 is not reachable from entry "West"',
    );
  });

  it('needs a vault wall tile under the vault door', () => {
    const b = smallBank({ vault: { floor: 1, doorX: 9, doorY: 2, code: [1, 2, 3] } });
    expect(checkBuilding(b)).toContain('vault door (9, 2) on floor 1 must be a vault wall tile');
  });

  it('opens a keycard door only when its keycard can be reached first', () => {
    const red = withTile(smallBank(), 0, 4, 3, Tile.RedDoor);
    const keyOutside = { color: 'red' as const, floor: 0, x: 2, y: 2 };
    const keyBehindDoor = { color: 'red' as const, floor: 0, x: 2, y: 4 };
    const wrongColour = { color: 'blue' as const, floor: 0, x: 2, y: 2 };
    expect(checkBuilding({ ...red, keycards: [keyOutside] })).toEqual([]);
    expect(checkBuilding({ ...red, keycards: [keyBehindDoor] })).toContain(
      'vault door (2, 3) on floor 1 is not reachable from entry "West"',
    );
    expect(checkBuilding({ ...red, keycards: [wrongColour] }).length).toBeGreaterThan(0);
  });

  it('wants vault loot behind the vault door and other loot outside it', () => {
    const b = smallBank({
      loot: [
        { type: 'cash', floor: 0, x: 8, y: 4, inVault: true },
        { type: 'gold', floor: 1, x: 3, y: 2, inVault: false },
      ],
    });
    expect(checkBuilding(b)).toEqual([
      'loot[0] (cash) (8, 4) on floor 0 is marked inVault but is reachable with the vault shut',
      'loot[1] (gold) (3, 2) on floor 1 is not reachable from entry "West" without opening the vault (set inVault)',
      'loot[0] (cash) (8, 4) on floor 0 is marked inVault but is reachable with the vault shut',
      'loot[1] (gold) (3, 2) on floor 1 is not reachable from entry "East" without opening the vault (set inVault)',
    ]);
  });

  it('rejects guard legs through walls or closed doors, including the leg back to the start', () => {
    const throughDoor = smallBank({
      guards: [
        {
          id: 'g1',
          floor: 0,
          patrol: [
            [4, 2],
            [4, 4],
          ],
          facing: 90,
        },
      ],
    });
    expect(checkBuilding(throughDoor)).toEqual([
      'guard "g1" leg (4, 2) → (4, 4) crosses a solid tile at (4, 3)',
      'guard "g1" leg (4, 4) → (4, 2) crosses a solid tile at (4, 3)',
    ]);
    const standing = smallBank({ guards: [{ id: 'g1', floor: 1, patrol: [[6, 2]], facing: 90 }] });
    expect(checkBuilding(standing)).toEqual([]);
  });
});

describe('reach', () => {
  it('steps N, E, S, W only, so a diagonal gap is not a route', () => {
    const b = smallBank({}, [['.#', '#.']]);
    const reached = flood(b, { floor: 0, x: 0, y: 0 }, new Set(), false);
    expect(isReached(b, reached, { floor: 0, x: 0, y: 0 })).toBe(true);
    expect(isReached(b, reached, { floor: 0, x: 1, y: 1 })).toBe(false);
  });

  it('climbs stairs to the same tile on the next floor and back', () => {
    const b = smallBank();
    const { reached } = explore(b, { floor: 0, x: 1, y: 1 }, false);
    expect(isReached(b, reached, { floor: 1, x: 7, y: 5 })).toBe(true);
    expect(isReached(b, reached, { floor: 1, x: 8, y: 1 })).toBe(true);
  });

  it('passes the vault door only when the vault is open', () => {
    const b = smallBank();
    const inside = { floor: 1, x: 2, y: 2 };
    expect(isReached(b, explore(b, b.entries[0] ?? inside, false).reached, inside)).toBe(false);
    expect(isReached(b, explore(b, b.entries[0] ?? inside, true).reached, inside)).toBe(true);
  });

  it('collects keycards along the way, including one that unlocks the next', () => {
    // Red keycard, then the red door, then the blue keycard behind it opens the blue door.
    const b = smallBank(
      {
        keycards: [
          { color: 'red', floor: 0, x: 1, y: 1 },
          { color: 'blue', floor: 0, x: 4, y: 1 },
        ],
      },
      [['#######', '#..R.B#', '#######']],
    );
    const { reached, keys } = explore(b, { floor: 0, x: 1, y: 1 }, false);
    expect([...keys].sort()).toEqual(['blue', 'red']);
    expect(isReached(b, reached, { floor: 0, x: 5, y: 1 })).toBe(true);
  });

  it('reaches the vault door from any side tile next to it', () => {
    const b = smallBank();
    expect(vaultDoorReached(b, explore(b, { floor: 0, x: 1, y: 1 }, false).reached)).toBe(true);
  });

  it('wants solid decor on cover tiles, walkable decor on floor, and known kinds', () => {
    const b = smallBank();
    const f = b.floors[0];
    if (f === undefined) throw new Error('no floor');
    f.tiles[1 * f.width + 5] = 10; // cover at (5, 1)
    f.tiles[1 * f.width + 6] = 10; // cover at (6, 1)
    b.decor = [
      { kind: 'parked_van', floor: 0, x: 5, y: 1, rot: 90 }, // 2×1 over both cover tiles
      { kind: 'bin', floor: 0, x: 2, y: 2, rot: 0 },
    ];
    expect(checkBuilding(b)).toEqual([]);
    b.decor = [
      { kind: 'desk', floor: 0, x: 2, y: 1, rot: 0 },
      { kind: 'bin', floor: 0, x: 5, y: 1, rot: 0 },
      { kind: 'throne', floor: 0, x: 2, y: 2, rot: 0 },
      { kind: 'desk', floor: 0, x: 6, y: 1, rot: 0 },
      { kind: 'desk', floor: 0, x: 6, y: 1, rot: 90 },
    ];
    expect(checkBuilding(b)).toEqual([
      'decor[0] (desk) (2, 1) on floor 0: solid decor needs a cover tile at (2, 1) on floor 0',
      'decor[1] (bin) (5, 1) on floor 0: walkable decor needs a floor tile at (5, 1) on floor 0',
      expect.stringMatching(/^decor\[2\] \(throne\) \(2, 2\) on floor 0: unknown kind/),
      'decor[4] (desk) (6, 1) on floor 0: overlaps other solid decor at (6, 1) on floor 0',
    ]);
  });
});
