// The vault (docs/spec-sim.md, Vault: dial and Vault: drill). Runs in the vault phase of step,
// after interactions and gadgets.
//
// Reached: the first tick the player is within INTERACT_REACH_UNITS of the vault door tile centre.
//
// Presses: interact.ts makes the vault door a press target while the vault is closed. The tick the
// interact bit goes down at the door, player.interact becomes {kind: Dial, ticks: 1}; holding it
// does not press again. A press with the run bit held (Shift+E) starts the drill instead of
// clicking the dial, and the held kind becomes Drill.
//
// Dial: three numbers 0–99 from Building.vault.code. While the player stands at the door and the
// dial is free (vault closed, not drilling, no lockout) it turns one number every
// DIAL_TICKS_PER_NUMBER ticks, wrapping 99 → 0, starting at 0 going up. A press reads the number
// shown before this tick's turn. Within ±DIAL_TOLERANCE of the current target (counting round the
// wrap) = next number and the dial reverses; a miss = DIAL_LOCKOUT_TICKS ticks in which presses
// are ignored and the dial does not turn. Silent. The third number opens the vault.
//
// Drill: drillTicks = DRILL_TICKS and Heat +HEAT_DRILL on the press tick; noise.ts makes drill
// noise from that tick on. It counts down by one each later tick, wherever the player is, and
// opens the vault when it reaches 0. The dial is frozen while drilling.
//
// Open: the door tile becomes OpenDoor (walkable, no longer blocks sight), splits.vaultOpen is set
// and a vault-open event fires. The police clock starts in the police phase.
import {
  DIAL_LOCKOUT_TICKS,
  DIAL_NUMBERS,
  DIAL_TICKS_PER_NUMBER,
  DIAL_TOLERANCE,
  DRILL_TICKS,
  INTERACT_REACH_UNITS,
} from './constants';
import { dist2 } from './fixed';
import { drillHeat } from './heat';
import { tileCentre } from './run';
import { InteractKind, Tile, type RunState, type SimEvent } from './types';

/** True if the player is within reach of the vault door tile centre. */
export function atVaultDoor(s: RunState): boolean {
  const v = s.building.vault;
  const p = s.player;
  const r2 = INTERACT_REACH_UNITS * INTERACT_REACH_UNITS;
  return p.floor === v.floor && dist2(p.x, p.y, tileCentre(v.doorX), tileCentre(v.doorY)) <= r2;
}

/** Steps between two dial numbers going the short way round (0–50). */
export function dialDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % DIAL_NUMBERS;
  return Math.min(d, DIAL_NUMBERS - d);
}

/** True if a press on `dial` counts for `target`. */
export function dialHit(dial: number, target: number): boolean {
  return dialDistance(dial, target) <= DIAL_TOLERANCE;
}

/** The dial number after one turn in direction dir (+1 or −1), wrapping round 0–99. */
export function turnDial(dial: number, dir: number): number {
  return (dial + dir + DIAL_NUMBERS) % DIAL_NUMBERS;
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

/** A dial press: next number on a hit, lockout on a miss. Ignored while locked out or drilling. */
export function pressDial(s: RunState, events: SimEvent[]): void {
  const v = s.vault;
  if (v.open || v.drillTicks > 0 || v.lockoutTicks > 0) return;
  const target = s.building.vault.code[v.stage] ?? 0;
  if (!dialHit(v.dial, target)) {
    v.lockoutTicks = DIAL_LOCKOUT_TICKS;
    events.push({ type: 'dial-click', dial: v.dial, stage: v.stage, correct: false });
    events.push({ type: 'dial-lockout' });
    return;
  }
  v.stage += 1;
  v.dialDir = -v.dialDir;
  v.dialTicks = 0;
  events.push({ type: 'dial-click', dial: v.dial, stage: v.stage, correct: true });
  if (v.stage >= s.building.vault.code.length) openVault(s, events);
}

/** Start the drill: Heat +HEAT_DRILL. Ignored if it is already running or the vault is open. */
export function startDrill(s: RunState, events: SimEvent[]): void {
  const v = s.vault;
  if (v.open || v.drillTicks > 0) return;
  v.drillTicks = DRILL_TICKS;
  events.push({ type: 'drill-start' });
  drillHeat(s, events);
}

/** Vault phase of step. `run` is this tick's run bit (Shift+E at the door drills). */
export function updateVault(s: RunState, run: boolean, events: SimEvent[]): void {
  const v = s.vault;
  const atDoor = atVaultDoor(s);
  if (atDoor && !v.reached) {
    v.reached = true;
    s.splits.vaultReached = s.tick + 1;
    events.push({ type: 'vault-reached' });
  }
  if (v.open) return;

  // Timers count down before the press, so a press keeps its full count on the tick it happens:
  // a miss on tick T blocks presses and turning on ticks T+1 … T+DIAL_LOCKOUT_TICKS.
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
  if (it.kind === InteractKind.Dial && it.ticks === 1) {
    if (run) {
      if (v.drillTicks === 0) {
        it.kind = InteractKind.Drill;
        startDrill(s, events);
      }
    } else if (!locked) {
      pressDial(s, events);
    }
  }
  if (v.open || locked || v.lockoutTicks > 0 || v.drillTicks > 0 || !atDoor) return;
  v.dialTicks += 1;
  if (v.dialTicks < DIAL_TICKS_PER_NUMBER) return;
  v.dialTicks = 0;
  v.dial = turnDial(v.dial, v.dialDir);
}
