// Interactions, loot and exits (docs/spec-sim.md, Interact, Carry weight and Escape).
//
// Hold-to-interact: while the interact bit is held, the player works on one target and
// player.interact.ticks counts up by 1 per tick; the action completes on the tick the count reaches
// interactTotal(kind) (door 10, keycard 10, loot 15, glass 60). The interaction is cancelled (with an
// interact-cancel event and progress lost) when interact is released, the player changes floor, or
// the target leaves reach or stops being valid. Moving within reach does not cancel it.
//
// Targets: a target is in reach when the player's centre is within INTERACT_REACH_UNITS of the
// target tile's centre. Valid targets are untaken keycards, untaken loot that fits under
// MAX_CARRY_HALF_UNITS (vault loot only once the vault is open), closed doors (red and blue
// doors only with the matching keycard), glass (only with a glass cutter charge) and the closed
// vault door. The nearest wins; ties go to keycards, then loot, then doors and glass (array /
// row-major order), then the vault door.
//
// The vault door is a press target (kind Lock): it never completes. It stays held while interact
// is down, with ticks counting, and vault.ts acts on the tick ticks is 1 (a ring check, or the
// drill with run held, which turns the kind into Drill). Releasing a press is not a cancel, so it
// pushes no interact-cancel event.
//
// Completed actions: a door becomes OpenDoor and makes a door noise; a keycard is added to the
// player's keycards; loot adds its weight and value; glass is cut (gadgets.ts cutGlass: the tile
// becomes floor, a cutter charge is used, glass-cut noise). Each pushes its SimEvent.
import { toTile } from './building';
import {
  INTERACT_REACH_UNITS,
  LOOT_HALF_UNITS,
  LOOT_VALUE,
  MAX_CARRY_HALF_UNITS,
  NOISE_DOOR_RADIUS_UNITS,
} from './constants';
import { dist2 } from './fixed';
import { canCutGlass, cutGlass } from './gadgets';
import { tileNoise, type Noise } from './noise';
import { tileCentre } from './run';
import { endEscaped } from './scoring';
import { atVaultDoor } from './vault';
import {
  InteractKind,
  RunStatus,
  Tile,
  type InteractKindCode,
  type LootType,
  type RunState,
  type SimEvent,
} from './types';
import { interactTotal } from './view';

/** Something the player can work on: a keycard or loot index, or a door's tile index. */
export type InteractTarget = { kind: InteractKindCode; index: number };

const REACH2 = INTERACT_REACH_UNITS * INTERACT_REACH_UNITS;

/** True if the centre of tile (tx, ty) on the player's floor is within reach. */
function inReach(s: RunState, floor: number, tx: number, ty: number): boolean {
  const p = s.player;
  return floor === p.floor && dist2(p.x, p.y, tileCentre(tx), tileCentre(ty)) <= REACH2;
}

/** Squared distance from the player to the centre of tile (tx, ty). */
function reach2(s: RunState, tx: number, ty: number): number {
  return dist2(s.player.x, s.player.y, tileCentre(tx), tileCentre(ty));
}

/** True if a loot type fits in what the player already carries. */
export function lootFits(carryHalfUnits: number, type: LootType): boolean {
  return carryHalfUnits + LOOT_HALF_UNITS[type] <= MAX_CARRY_HALF_UNITS;
}

/** True if the player can open this tile code as a door now. */
export function canOpenDoor(s: RunState, tile: number): boolean {
  if (tile === Tile.Door) return true;
  if (tile === Tile.RedDoor) return s.player.keycards.red;
  if (tile === Tile.BlueDoor) return s.player.keycards.blue;
  return false;
}

/** The (x, y) tile of a door or glass tile index on the player's floor, or null if off the floor. */
function doorTile(s: RunState, index: number): { tx: number; ty: number; tile: number } | null {
  const f = s.building.floors[s.player.floor];
  const tiles = s.tiles[s.player.floor];
  if (f === undefined || tiles === undefined || index < 0 || index >= tiles.length) return null;
  return { tx: index % f.width, ty: Math.trunc(index / f.width), tile: tiles[index] ?? Tile.Wall };
}

/** True if the target can still be worked on this tick. */
export function targetValid(s: RunState, t: InteractTarget): boolean {
  switch (t.kind) {
    case InteractKind.Keycard: {
      const k = s.building.keycards[t.index];
      return k !== undefined && s.keycardTaken[t.index] === false && inReach(s, k.floor, k.x, k.y);
    }
    case InteractKind.Loot: {
      const l = s.building.loot[t.index];
      return (
        l !== undefined &&
        s.lootTaken[t.index] === false &&
        (!l.inVault || s.vault.open) &&
        lootFits(s.player.carryHalfUnits, l.type) &&
        inReach(s, l.floor, l.x, l.y)
      );
    }
    case InteractKind.Door: {
      const d = doorTile(s, t.index);
      return d !== null && canOpenDoor(s, d.tile) && inReach(s, s.player.floor, d.tx, d.ty);
    }
    case InteractKind.Glass: {
      const d = doorTile(s, t.index);
      return (
        d !== null &&
        d.tile === Tile.Glass &&
        canCutGlass(s) &&
        inReach(s, s.player.floor, d.tx, d.ty)
      );
    }
    case InteractKind.Lock:
    case InteractKind.Drill:
      return !s.vault.open && atVaultDoor(s);
    default:
      return false;
  }
}

/** The nearest valid target in reach, or null. See the header for the tie order. */
export function findTarget(s: RunState): InteractTarget | null {
  let best: InteractTarget | null = null;
  let bestD2 = REACH2 + 1;
  const consider = (kind: InteractKindCode, index: number, tx: number, ty: number): void => {
    const t = { kind, index };
    const d2 = reach2(s, tx, ty);
    if (d2 < bestD2 && targetValid(s, t)) {
      best = t;
      bestD2 = d2;
    }
  };
  s.building.keycards.forEach((k, i) => consider(InteractKind.Keycard, i, k.x, k.y));
  s.building.loot.forEach((l, i) => consider(InteractKind.Loot, i, l.x, l.y));
  // Doors and glass: only the 3×3 tiles around the player can be within one tile of reach.
  const f = s.building.floors[s.player.floor];
  if (f !== undefined) {
    const px = toTile(s.player.x);
    const py = toTile(s.player.y);
    for (let ty = py - 1; ty <= py + 1; ty++) {
      for (let tx = px - 1; tx <= px + 1; tx++) {
        if (tx < 0 || ty < 0 || tx >= f.width || ty >= f.height) continue;
        const index = ty * f.width + tx;
        const glass = s.tiles[s.player.floor]?.[index] === Tile.Glass;
        consider(glass ? InteractKind.Glass : InteractKind.Door, index, tx, ty);
      }
    }
  }
  const v = s.building.vault;
  consider(InteractKind.Lock, 0, v.doorX, v.doorY);
  return best;
}

/** Drop the current interaction, with an interact-cancel event if a hold was in progress. */
export function cancelInteract(s: RunState, events: SimEvent[]): void {
  const it = s.player.interact;
  if (it.kind === InteractKind.None) return;
  if (interactTotal(it.kind) > 0) events.push({ type: 'interact-cancel', kind: it.kind });
  it.kind = InteractKind.None;
  it.index = 0;
  it.ticks = 0;
}

/** Apply a finished interaction. Door and glass noises go into `noises` for the noise phase. */
function complete(s: RunState, t: InteractTarget, noises: Noise[], events: SimEvent[]): void {
  const p = s.player;
  switch (t.kind) {
    case InteractKind.Keycard: {
      const k = s.building.keycards[t.index];
      if (k === undefined) return;
      s.keycardTaken[t.index] = true;
      p.keycards[k.color] = true;
      events.push({ type: 'keycard', index: t.index, color: k.color });
      return;
    }
    case InteractKind.Loot: {
      const l = s.building.loot[t.index];
      if (l === undefined) return;
      const value = LOOT_VALUE[l.type];
      s.lootTaken[t.index] = true;
      p.carried.push(t.index);
      p.carryHalfUnits += LOOT_HALF_UNITS[l.type];
      p.carriedValue += value;
      s.splits.lastLoot = s.tick + 1;
      events.push({ type: 'loot', index: t.index, lootType: l.type, value });
      return;
    }
    case InteractKind.Door: {
      const tiles = s.tiles[p.floor];
      const d = doorTile(s, t.index);
      if (tiles === undefined || d === null) return;
      tiles[t.index] = Tile.OpenDoor;
      events.push({ type: 'door-open', floor: p.floor, x: d.tx, y: d.ty });
      noises.push(tileNoise(p.floor, d.tx, d.ty, NOISE_DOOR_RADIUS_UNITS));
      return;
    }
    case InteractKind.Glass: {
      const d = doorTile(s, t.index);
      if (d !== null) cutGlass(s, d.tx, d.ty, noises, events);
      return;
    }
    default:
      return;
  }
}

/**
 * Interaction phase of step (after movement). `held` is this tick's interact bit; `floorChanged`
 * is true if movement took the stairs this tick.
 */
export function updateInteract(
  s: RunState,
  held: boolean,
  floorChanged: boolean,
  noises: Noise[],
  events: SimEvent[],
): void {
  const it = s.player.interact;
  if (it.kind !== InteractKind.None) {
    if (!held || floorChanged || !targetValid(s, it)) cancelInteract(s, events);
  }
  if (!held) return;
  if (it.kind === InteractKind.None) {
    const t = findTarget(s);
    if (t === null) return;
    it.kind = t.kind;
    it.index = t.index;
    it.ticks = 0;
  }
  it.ticks += 1;
  const total = interactTotal(it.kind);
  if (total === 0 || it.ticks < total) return; // presses stay held; vault.ts acts on them
  const done = { kind: it.kind, index: it.index };
  it.kind = InteractKind.None;
  it.index = 0;
  it.ticks = 0;
  complete(s, done, noises, events);
}

/** Index of the exit whose tile holds the player's centre, or −1. Exits are checked in order. */
export function exitUnderPlayer(s: RunState): number {
  const p = s.player;
  const tx = toTile(p.x);
  const ty = toTile(p.y);
  return s.building.exits.findIndex((e) => e.floor === p.floor && e.x === tx && e.y === ty);
}

/** Escape check: the player's centre on an exit tile ends the run as escaped. */
export function checkEscape(s: RunState, events: SimEvent[]): void {
  if (s.status !== RunStatus.Running) return;
  const exit = exitUnderPlayer(s);
  if (exit >= 0) endEscaped(s, exit, events);
}
