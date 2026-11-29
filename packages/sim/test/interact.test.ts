import { describe, expect, it } from 'vitest';
import {
  INTERACT_DOOR_TICKS,
  INTERACT_KEYCARD_TICKS,
  INTERACT_LOOT_TICKS,
  LOOT_VALUE,
  MAX_CARRY_HALF_UNITS,
  NOISE_DOOR_RADIUS_UNITS,
} from '../src/constants';
import { findTarget, lootFits, updateInteract } from '../src/interact';
import type { Noise } from '../src/noise';
import { step } from '../src/step';
import { Dir, InteractKind, Tile, type RunState, type SimEvent } from '../src/types';
import { centre, inputOf, placePlayer, run } from './helpers';
import { interactRun, lootRun, ROOM } from './interact-helpers';

const HOLD = inputOf({ interact: true });

/** Red door at (2, 1), blue door at (4, 1); the keycard is on the start tile (7, 2), out of reach. */
const LOCKED: readonly string[] = ['111111111', '114151111', '100000001', '111111111'];
function lockedRun(color: 'red' | 'blue' = 'red'): RunState {
  return interactRun(LOCKED, [7, 2], { keycards: [{ color, floor: 0, x: 7, y: 2 }] });
}

/** Plain door at (3, 1) between two rooms; the player starts at (2, 1). */
const DOORWAY: readonly string[] = ['1111111', '1003001', '1111111'];

const tileOf = (s: RunState, x: number, y: number): number =>
  s.tiles[0]?.[y * (s.building.floors[0]?.width ?? 0) + x] ?? -1;
const types = (events: SimEvent[]): string[] => events.map((e) => e.type);

describe('doors', () => {
  it('a plain door opens after exactly 10 held ticks, with an event and a door noise', () => {
    const s = interactRun(DOORWAY, [2, 1]);
    expect(run(s, HOLD, INTERACT_DOOR_TICKS - 1)).toEqual([]);
    expect(s.player.interact).toEqual({ kind: InteractKind.Door, index: 7 + 3, ticks: 9 });
    expect(tileOf(s, 3, 1)).toBe(Tile.Door);

    const events = step(s, HOLD);
    expect(tileOf(s, 3, 1)).toBe(Tile.OpenDoor);
    expect(events).toEqual([
      { type: 'door-open', floor: 0, x: 3, y: 1 },
      { type: 'noise', floor: 0, x: centre(3), y: centre(1), radius: NOISE_DOOR_RADIUS_UNITS },
    ]);
    expect(s.player.interact.kind).toBe(InteractKind.None);
  });

  it('an opened door can be walked through, and is no longer a target', () => {
    const s = interactRun(DOORWAY, [2, 1]);
    run(s, HOLD, INTERACT_DOOR_TICKS);
    expect(findTarget(s)).toBeNull();
    run(s, inputOf({ dir: Dir.E }), 20);
    expect(s.player.x).toBe(centre(4));
  });
});

describe('keycards and locked doors', () => {
  it('red keycard opens the red door only', () => {
    const s = lockedRun();
    // Without the keycard neither locked door is a target.
    placePlayer(s, 0, 2, 2);
    expect(run(s, HOLD, 30)).toEqual([]);
    expect(tileOf(s, 2, 1)).toBe(Tile.RedDoor);

    // Pick up the red keycard: 10 ticks.
    placePlayer(s, 0, 7, 2);
    const pick = run(s, HOLD, INTERACT_KEYCARD_TICKS);
    expect(pick).toEqual([{ type: 'keycard', index: 0, color: 'red' }]);
    expect(s.player.keycards).toEqual({ red: true, blue: false });
    expect(s.keycardTaken).toEqual([true]);

    // Blue door stays shut however long interact is held.
    placePlayer(s, 0, 4, 2);
    expect(run(s, HOLD, 60)).toEqual([]);
    expect(tileOf(s, 4, 1)).toBe(Tile.BlueDoor);

    // Red door opens in 10 ticks.
    placePlayer(s, 0, 2, 2);
    expect(types(run(s, HOLD, INTERACT_DOOR_TICKS))).toEqual(['door-open', 'noise']);
    expect(tileOf(s, 2, 1)).toBe(Tile.OpenDoor);
    expect(tileOf(s, 4, 1)).toBe(Tile.BlueDoor);
  });

  it('blue keycard opens the blue door and not the red one', () => {
    const s = lockedRun('blue');
    run(s, HOLD, INTERACT_KEYCARD_TICKS);
    expect(s.player.keycards).toEqual({ red: false, blue: true });
    placePlayer(s, 0, 2, 2);
    expect(run(s, HOLD, 30)).toEqual([]);
    placePlayer(s, 0, 4, 2);
    run(s, HOLD, INTERACT_DOOR_TICKS);
    expect(tileOf(s, 4, 1)).toBe(Tile.OpenDoor);
    expect(tileOf(s, 2, 1)).toBe(Tile.RedDoor);
  });

  it('diagonal doors are out of reach', () => {
    const s = lockedRun();
    s.player.keycards.red = true;
    s.keycardTaken[0] = true;
    placePlayer(s, 0, 3, 2);
    expect(findTarget(s)).toBeNull(); // (3, 2) is diagonal to both doors
  });
});

describe('hold, release and cancel', () => {
  it('interact is cancelled when moving away, and progress restarts', () => {
    const s = lootRun(['cash']);
    run(s, HOLD, 5);
    expect(s.player.interact).toEqual({ kind: InteractKind.Loot, index: 0, ticks: 5 });

    // Running east while holding: still in reach for 5 ticks (835 units), out on the 6th (1002).
    const away = inputOf({ dir: Dir.E, run: true, interact: true });
    expect(run(s, away, 5).filter((e) => e.type === 'interact-cancel')).toEqual([]);
    expect(s.player.interact.ticks).toBe(10);
    const events = step(s, away);
    expect(events).toContainEqual({ type: 'interact-cancel', kind: InteractKind.Loot });
    expect(s.player.interact).toEqual({ kind: InteractKind.None, index: 0, ticks: 0 });
    expect(s.lootTaken).toEqual([false]);

    // Back on the bag the full 15 ticks are needed again.
    placePlayer(s, 0, 3, 2);
    run(s, HOLD, INTERACT_LOOT_TICKS - 1);
    expect(s.lootTaken).toEqual([false]);
    step(s, HOLD);
    expect(s.lootTaken).toEqual([true]);
  });

  it('releasing interact cancels; not holding with nothing in progress emits nothing', () => {
    const s = lootRun(['cash']);
    run(s, HOLD, 7);
    expect(step(s, inputOf())).toEqual([{ type: 'interact-cancel', kind: InteractKind.Loot }]);
    expect(s.player.interact.kind).toBe(InteractKind.None);
    expect(step(s, inputOf())).toEqual([]);
  });

  it('changing floor cancels', () => {
    const s = lootRun(['cash']);
    run(s, HOLD, 3);
    const noises: Noise[] = [];
    const events: SimEvent[] = [];
    updateInteract(s, true, true, noises, events);
    expect(events[0]).toEqual({ type: 'interact-cancel', kind: InteractKind.Loot });
    // The same tick then starts again on whatever is in reach (the bag is on this floor here).
    expect(s.player.interact).toEqual({ kind: InteractKind.Loot, index: 0, ticks: 1 });
  });

  it('the nearest target wins: a bag underfoot before an adjacent door', () => {
    const s = interactRun(DOORWAY, [2, 1], {
      loot: [{ type: 'bonds', floor: 0, x: 2, y: 1, inVault: false }],
    });
    expect(findTarget(s)).toEqual({ kind: InteractKind.Loot, index: 0 });
    run(s, HOLD, INTERACT_LOOT_TICKS);
    expect(findTarget(s)).toEqual({ kind: InteractKind.Door, index: 10 });
  });

  it('nothing in reach means holding interact does nothing', () => {
    const s = interactRun(ROOM, [1, 1], {
      loot: [{ type: 'cash', floor: 0, x: 3, y: 1, inVault: false }],
    });
    expect(run(s, HOLD, 40)).toEqual([]);
    expect(s.player.interact.kind).toBe(InteractKind.None);
  });
});

describe('loot', () => {
  it('a bag takes 15 ticks and adds its weight, value and the last-loot split', () => {
    const s = lootRun(['gold']);
    expect(run(s, HOLD, INTERACT_LOOT_TICKS - 1)).toEqual([]);
    const events = step(s, HOLD);
    expect(events).toEqual([{ type: 'loot', index: 0, lootType: 'gold', value: LOOT_VALUE.gold }]);
    expect(s.player).toMatchObject({ carried: [0], carryHalfUnits: 4, carriedValue: 600 });
    expect(s.lootTaken).toEqual([true]);
    expect(s.splits.lastLoot).toBe(INTERACT_LOOT_TICKS);
  });

  it('holding on a pile picks bags up one after another in array order', () => {
    const s = lootRun(['cash', 'bonds']);
    const events = run(s, HOLD, 2 * INTERACT_LOOT_TICKS);
    expect(events.map((e) => (e.type === 'loot' ? e.lootType : e.type))).toEqual(['cash', 'bonds']);
    expect(s.player).toMatchObject({ carried: [0, 1], carryHalfUnits: 3, carriedValue: 650 });
  });

  it('cannot exceed max carry: full at 12 half-units, nothing more is picked up', () => {
    const s = lootRun(['gold', 'gold', 'gold', 'cash', 'bonds']);
    run(s, HOLD, 3 * INTERACT_LOOT_TICKS);
    expect(s.player.carryHalfUnits).toBe(MAX_CARRY_HALF_UNITS);
    expect(findTarget(s)).toBeNull();
    expect(run(s, HOLD, 60)).toEqual([]);
    expect(s.lootTaken).toEqual([true, true, true, false, false]);
    expect(s.player.carriedValue).toBe(3 * LOOT_VALUE.gold);
  });

  it('a bag that would go over is skipped while a lighter one still fits', () => {
    const s = lootRun(['gold', 'gold', 'cash', 'bonds', 'cash', 'bonds']);
    run(s, HOLD, 10 * INTERACT_LOOT_TICKS);
    expect(s.lootTaken).toEqual([true, true, true, true, false, true]); // 4+4+2+1, cash 13 > 12, bonds 12
    expect(s.player.carryHalfUnits).toBe(12);
  });

  it('lootFits checks the half-unit weights against the limit', () => {
    expect(lootFits(0, 'gold')).toBe(true);
    expect(lootFits(8, 'gold')).toBe(true);
    expect(lootFits(9, 'gold')).toBe(false);
    expect(lootFits(10, 'cash')).toBe(true);
    expect(lootFits(11, 'cash')).toBe(false);
    expect(lootFits(11, 'bonds')).toBe(true);
    expect(lootFits(12, 'bonds')).toBe(false);
  });

  it('vault loot can only be taken once the vault is open', () => {
    const s = lootRun(['gold'], true);
    expect(run(s, HOLD, 30)).toEqual([]);
    s.vault.open = true;
    run(s, HOLD, INTERACT_LOOT_TICKS);
    expect(s.lootTaken).toEqual([true]);
  });
});
