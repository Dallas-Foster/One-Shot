// Gadgets (docs/spec-sim.md, Gadgets). Charges per run come from GADGET_CHARGES (player.charges,
// indexed by Gadget code).
//
// Thrown gadgets (decoy radio, EMP puck, smoke) fire on every tick whose input carries their slot,
// at the input's target tile on the player's floor. A throw is valid when the player has a charge,
// the target tile is walkable (floor, open door, stairs), its centre is within the gadget's throw
// range of the player's centre, and the throw line is clear: no solid tile (wall, glass, closed
// door, vault wall) strictly between the player's tile and the target. Smoke does not stop a throw.
// An invalid throw does nothing and consumes nothing. A valid one uses a charge and pushes a gadget
// event (tile coordinates).
// - Decoy: adds a decoy effect for DECOY_NOISE_TICKS ticks; noise.ts makes it beep.
// - EMP: every camera on the floor whose tile centre is within EMP_RADIUS_UNITS of the target's
//   centre is disabled for EMP_DISABLE_TICKS ticks (a longer remaining time is kept). A throw with
//   no camera in range is still valid and still uses the charge.
// - Smoke: adds a 3×3 cloud for SMOKE_TICKS ticks; los.ts treats it as blocking sight.
// Effects count down at the start of the gadget phase, before new throws, and are removed at 0, so
// an effect thrown on tick T is active on ticks T … T + duration − 1.
//
// Glass cutter: never thrown (its slot in the input does nothing). While the player has a cutter
// charge, glass is an interact target (interact.ts, INTERACT_GLASS_TICKS); finishing the cut turns
// the tile into floor, uses one charge and makes a glass-cut noise.
import { isSolid, tileAt, toTile } from './building';
import {
  DECOY_NOISE_TICKS,
  DECOY_THROW_RANGE_UNITS,
  EMP_DISABLE_TICKS,
  EMP_RADIUS_UNITS,
  EMP_THROW_RANGE_UNITS,
  NOISE_GLASS_CUT_RADIUS_UNITS,
  SMOKE_THROW_RANGE_UNITS,
  SMOKE_TICKS,
} from './constants';
import { dist2 } from './fixed';
import { clearLine } from './los';
import { tileNoise, type Noise } from './noise';
import { tileCentre } from './run';
import {
  Gadget,
  Tile,
  type GadgetCode,
  type RunState,
  type SimEvent,
  type TimedTileEffect,
} from './types';

/** Throw range in units for a gadget code; 0 for codes that cannot be thrown. */
export function throwRange(gadget: number): number {
  switch (gadget) {
    case Gadget.Decoy:
      return DECOY_THROW_RANGE_UNITS;
    case Gadget.Emp:
      return EMP_THROW_RANGE_UNITS;
    case Gadget.Smoke:
      return SMOKE_THROW_RANGE_UNITS;
    default:
      return 0;
  }
}

/**
 * True if the target tile is a valid throw for this gadget right now, ignoring charges: walkable,
 * in range of the player and with a clear throw line. The client can use it for the cursor colour.
 */
export function canReach(s: RunState, gadget: number, tx: number, ty: number): boolean {
  const range = throwRange(gadget);
  if (range === 0) return false;
  const p = s.player;
  if (isSolid(tileAt(s, p.floor, tx, ty))) return false;
  if (dist2(p.x, p.y, tileCentre(tx), tileCentre(ty)) > range * range) return false;
  return clearLine(toTile(p.x), toTile(p.y), tx, ty, (x, y) => isSolid(tileAt(s, p.floor, x, y)));
}

/** True if throwing this gadget at (tx, ty) would work: a charge left and a reachable target. */
export function canThrow(s: RunState, gadget: number, tx: number, ty: number): boolean {
  return (s.player.charges[gadget] ?? 0) > 0 && canReach(s, gadget, tx, ty);
}

/** Disable every camera on the floor within EMP_RADIUS_UNITS of tile (tx, ty)'s centre. */
export function empBlast(s: RunState, floor: number, tx: number, ty: number): void {
  const r2 = EMP_RADIUS_UNITS * EMP_RADIUS_UNITS;
  const cx = tileCentre(tx);
  const cy = tileCentre(ty);
  for (let i = 0; i < s.cameras.length; i++) {
    const c = s.cameras[i];
    const def = s.building.cameras[i];
    if (c === undefined || def === undefined || def.floor !== floor) continue;
    if (dist2(tileCentre(def.x), tileCentre(def.y), cx, cy) > r2) continue;
    c.disabledTicks = Math.max(c.disabledTicks, EMP_DISABLE_TICKS);
  }
}

/**
 * Throw a gadget at tile (tx, ty) on the player's floor. Returns false, changing nothing, if the
 * throw is invalid (see the header); otherwise applies it, uses a charge and pushes a gadget event.
 */
export function throwGadget(
  s: RunState,
  gadget: number,
  tx: number,
  ty: number,
  events: SimEvent[],
): boolean {
  if (!canThrow(s, gadget, tx, ty)) return false;
  const floor = s.player.floor;
  if (gadget === Gadget.Decoy) {
    s.decoys.push({ floor, x: tx, y: ty, ticks: DECOY_NOISE_TICKS });
  } else if (gadget === Gadget.Smoke) {
    s.smoke.push({ floor, x: tx, y: ty, ticks: SMOKE_TICKS });
  } else {
    empBlast(s, floor, tx, ty);
  }
  s.player.charges[gadget] = (s.player.charges[gadget] ?? 0) - 1;
  events.push({ type: 'gadget', gadget: gadget as GadgetCode, floor, x: tx, y: ty });
  return true;
}

/** Count one tick off each effect and drop the ones that reach 0, keeping array order. */
function countDown(effects: TimedTileEffect[]): void {
  let kept = 0;
  for (const e of effects) {
    e.ticks -= 1;
    if (e.ticks > 0) effects[kept++] = e;
  }
  effects.length = kept;
}

/** Count down smoke clouds and decoys (EMP time counts down in cameras.ts). */
export function tickEffects(s: RunState): void {
  countDown(s.smoke);
  countDown(s.decoys);
}

/**
 * Gadget phase of step (after interactions): count effects down, then throw this tick's gadget
 * slot (0 = none; the cutter and unknown codes do nothing) at the input's target tile.
 */
export function updateGadgets(
  s: RunState,
  gadget: number,
  tx: number,
  ty: number,
  events: SimEvent[],
): void {
  tickEffects(s);
  if (gadget !== Gadget.None) throwGadget(s, gadget, tx, ty, events);
}

// ── Glass cutter ─────────────────────────────────────────────────────────────

/** True if the player has a glass cutter charge left. */
export function canCutGlass(s: RunState): boolean {
  return (s.player.charges[Gadget.Cutter] ?? 0) > 0;
}

/**
 * Finish cutting the glass at tile (tx, ty) on the player's floor: the tile becomes floor, one
 * cutter charge is used, a glass-cut event is pushed and its noise goes into `noises`.
 * Does nothing unless that tile is glass and a charge is left.
 */
export function cutGlass(
  s: RunState,
  tx: number,
  ty: number,
  noises: Noise[],
  events: SimEvent[],
): void {
  const floor = s.player.floor;
  const f = s.building.floors[floor];
  const tiles = s.tiles[floor];
  if (f === undefined || tiles === undefined || !canCutGlass(s)) return;
  if (tileAt(s, floor, tx, ty) !== Tile.Glass) return;
  tiles[ty * f.width + tx] = Tile.Floor;
  s.player.charges[Gadget.Cutter] = (s.player.charges[Gadget.Cutter] ?? 0) - 1;
  events.push({ type: 'glass-cut', floor, x: tx, y: ty });
  noises.push(tileNoise(floor, tx, ty, NOISE_GLASS_CUT_RADIUS_UNITS));
}
