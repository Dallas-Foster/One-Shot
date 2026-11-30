import { describe, expect, it } from 'vitest';
import {
  Dir,
  Gadget,
  Gait,
  GuardMode,
  InteractKind,
  RunStatus,
  Tile,
  type Building,
  type SimEvent,
} from '../src/types';

describe('numeric codes', () => {
  it('tile codes match the building format', () => {
    expect(Tile).toEqual({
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
    });
  });

  it('gadget codes match the input gadget slot (0 = none, 1–4)', () => {
    expect(Gadget).toEqual({ None: 0, Decoy: 1, Emp: 2, Smoke: 3, Cutter: 4 });
  });

  it('guard modes follow the state order in the spec', () => {
    expect(Object.keys(GuardMode)).toEqual([
      'Patrol',
      'Suspicious',
      'Investigate',
      'Alert',
      'Search',
    ]);
  });

  it('every code table uses distinct consecutive integers from 0', () => {
    for (const table of [Tile, Dir, Gadget, Gait, GuardMode, InteractKind, RunStatus]) {
      const values = Object.values(table);
      expect(values).toEqual(values.map((_, i) => i));
    }
  });
});

describe('type shapes', () => {
  it('accept a minimal building literal and a tagged event', () => {
    const b = {
      id: 'tiny',
      name: 'Tiny',
      version: 1,
      floors: [{ width: 2, height: 1, tiles: [Tile.Floor, Tile.Wall] }],
      unlockDay: [0],
      entries: [{ name: 'Front', floor: 0, x: 0, y: 0 }],
      guards: [{ id: 'g1', floor: 0, patrol: [[0, 0]], facing: 90 }],
      cameras: [],
      keycards: [],
      loot: [{ type: 'cash', floor: 0, x: 0, y: 0, inVault: false }],
      vault: { floor: 0, doorX: 1, doorY: 0, code: [10, 20, 30] },
      exits: [{ type: 'van', floor: 0, x: 0, y: 0 }],
      policeSpawns: [{ floor: 0, x: 0, y: 0 }],
    } satisfies Building;
    const e: SimEvent = { type: 'loot', index: 0, lootType: 'cash', value: 250 };
    expect(b.floors[0]?.tiles).toHaveLength(2);
    expect(e.type).toBe('loot');
  });
});
