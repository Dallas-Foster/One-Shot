// The vault (docs/spec-sim.md, Vault: lock and Vault: drill). Runs in the vault phase of step,
// after interactions and gadgets.
//
// Reached: the first tick the player is within INTERACT_REACH_UNITS of the vault door tile centre.
//
// Presses: interact.ts makes the vault door a press target while the vault is closed. The tick the
// interact bit goes down at the door, player.interact becomes {kind: Lock, ticks: 1}; holding it
// does not press again. A press with the run bit held (Shift+E) starts the drill instead of
// checking the ring, and the held kind becomes Drill.
//
// Lock: three rings, one at a time. Ring n has a green arc centred lockArc(code, n) degrees round
// it (from Building.vault.code) and LOCK_HALF_ARC[n] degrees either side. vault.ring is how far the
// current ring has turned, clockwise, from where it started; the arc sits at (arc + ring) on screen
// and the marker is fixed at 0 (the top). While the player stands at the door and the lock is free
// (vault closed, not drilling, no lockout) the ring turns LOCK_RING_SPEED[n] degrees a tick,
// clockwise for rings 0 and 2 and anticlockwise for ring 1. A press reads the ring before this
// tick's turn: the arc over the marker = a hit, and the next ring starts at 0 (it does not turn
// on the hit tick). A miss keeps the ring, makes a NOISE_LOCK_MISS_RADIUS_UNITS noise at the door,
// and starts a LOCK_MISS_LOCKOUT_TICKS lockout in which presses are ignored and the ring stops.
// The third hit opens the vault.
//
// Drill: drillTicks = DRILL_TICKS and Heat +HEAT_DRILL on the press tick; noise.ts makes drill
// noise from that tick on. It counts down by one each later tick, wherever the player is, and
// opens the vault when it reaches 0. The lock is frozen while drilling.
//
// Open: the door tile becomes OpenDoor (walkable, no longer blocks sight), splits.vaultOpen is set
// and a vault-open event fires. The police clock starts in the police phase.
import {
  DRILL_TICKS,
  INTERACT_REACH_UNITS,
  LOCK_CODE_NUMBERS,
  LOCK_HALF_ARC,
  LOCK_MISS_LOCKOUT_TICKS,
  LOCK_RING_DEGREES,
  LOCK_RING_SPEED,
  NOISE_LOCK_MISS_RADIUS_UNITS,
} from './constants';
import { dist2 } from './fixed';
import { drillHeat } from './heat';
import { tileNoise, type Noise } from './noise';
import { tileCentre } from './run';
import { InteractKind, Tile, type RunState, type SimEvent } from './types';

/** True if the player is within reach of the vault door tile centre. */
export function atVaultDoor(s: RunState): boolean {
  const v = s.building.vault;
  const p = s.player;
  const r2 = INTERACT_REACH_UNITS * INTERACT_REACH_UNITS;
  return p.floor === v.floor && dist2(p.x, p.y, tileCentre(v.doorX), tileCentre(v.doorY)) <= r2;
}

/** Degrees between two ring angles going the short way round (0–180). */
export function ringDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % LOCK_RING_DEGREES;
  return Math.min(d, LOCK_RING_DEGREES - d);
}

/** Centre of ring `stage`'s green arc, in degrees round the ring, from the building code. */
export function lockArc(code: readonly number[], stage: number): number {
  return Math.trunc(((code[stage] ?? 0) * LOCK_RING_DEGREES) / LOCK_CODE_NUMBERS);
}

/** Green arc half-width of ring `stage` in degrees. */
export function lockHalfArc(stage: number): number {
  return LOCK_HALF_ARC[stage] ?? LOCK_HALF_ARC[LOCK_HALF_ARC.length - 1] ?? 0;
}

/** Signed degrees ring `stage` turns per tick: + clockwise (rings 0 and 2), − anticlockwise. */
export function ringSpeed(stage: number): number {
  const speed = LOCK_RING_SPEED[stage] ?? LOCK_RING_SPEED[LOCK_RING_SPEED.length - 1] ?? 0;
  return stage % 2 === 0 ? speed : -speed;
}

/** A ring angle turned by `by` degrees, wrapped into 0–359. */
export function turnRing(ring: number, by: number): number {
  return (((ring + by) % LOCK_RING_DEGREES) + LOCK_RING_DEGREES) % LOCK_RING_DEGREES;
}

/** True if a press with the ring turned `ring` degrees puts the arc over the marker. */
export function lockHit(ring: number, arc: number, halfArc: number): boolean {
  return ringDistance(turnRing(arc, ring), 0) <= halfArc;
}

/** True if the ring turns on the next tick: player at the door, vault shut, lock free. */
export function lockTurning(s: RunState): boolean {
  const v = s.vault;
  return !v.open && v.lockoutTicks === 0 && v.drillTicks === 0 && atVaultDoor(s);
}

/** Open the vault door now. */
export function openVault(s: RunState, events: SimEvent[]): void {
  const v = s.vault;
  if (v.open) return;
  v.open = true;
  v.drillTicks = 0;
  v.lockoutTicks = 0;
  const b = s.building.vault;
  const f = s.building.floors[b.floor];
  const tiles = s.tiles[b.floor];
  if (f !== undefined && tiles !== undefined) tiles[b.doorY * f.width + b.doorX] = Tile.OpenDoor;
  s.splits.vaultOpen = s.tick + 1;
  events.push({ type: 'vault-open' });
}

/**
 * A lock press: next ring on a hit; noise and lockout on a miss. Ignored while locked out or
 * drilling. Returns true on a hit.
 */
export function pressLock(s: RunState, noises: Noise[], events: SimEvent[]): boolean {
  const v = s.vault;
  if (v.open || v.drillTicks > 0 || v.lockoutTicks > 0) return false;
  const b = s.building.vault;
  const stage = v.stage;
  if (!lockHit(v.ring, lockArc(b.code, stage), lockHalfArc(stage))) {
    v.lockoutTicks = LOCK_MISS_LOCKOUT_TICKS;
    events.push({ type: 'lock-check', stage, hit: false });
    noises.push(tileNoise(b.floor, b.doorX, b.doorY, NOISE_LOCK_MISS_RADIUS_UNITS));
    return false;
  }
  v.stage += 1;
  v.ring = 0;
  events.push({ type: 'lock-check', stage, hit: true });
  if (v.stage >= b.code.length) openVault(s, events);
  return true;
}

/** Start the drill: Heat +HEAT_DRILL. Ignored if it is already running or the vault is open. */
export function startDrill(s: RunState, events: SimEvent[]): void {
  const v = s.vault;
  if (v.open || v.drillTicks > 0) return;
  v.drillTicks = DRILL_TICKS;
  events.push({ type: 'drill-start' });
  drillHeat(s, events);
}

/**
 * Vault phase of step. `run` is this tick's run bit (Shift+E at the door drills). A missed ring
 * pushes its noise onto `noises` for the noise phase.
 */
export function updateVault(s: RunState, run: boolean, noises: Noise[], events: SimEvent[]): void {
  const v = s.vault;
  const atDoor = atVaultDoor(s);
  if (atDoor && !v.reached) {
    v.reached = true;
    s.splits.vaultReached = s.tick + 1;
    events.push({ type: 'vault-reached' });
  }
  if (v.open) return;

  // Timers count down before the press, so a press keeps its full count on the tick it happens:
  // a miss on tick T blocks presses and turning on ticks T+1 … T+LOCK_MISS_LOCKOUT_TICKS.
  const locked = v.lockoutTicks > 0;
  if (locked) v.lockoutTicks -= 1;
  if (v.drillTicks > 0) {
    v.drillTicks -= 1;
    if (v.drillTicks === 0) {
      openVault(s, events);
      return;
    }
  }

  const it = s.player.interact;
  if (it.kind === InteractKind.Lock && it.ticks === 1) {
    if (run) {
      if (v.drillTicks === 0) {
        it.kind = InteractKind.Drill;
        startDrill(s, events);
      }
    } else if (!locked && pressLock(s, noises, events)) {
      return; // a new ring starts still
    }
  }
  if (v.open || locked || v.lockoutTicks > 0 || v.drillTicks > 0 || !atDoor) return;
  v.ring = turnRing(v.ring, ringSpeed(v.stage));
}
