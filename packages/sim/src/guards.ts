// Guards (docs/spec-sim.md, Guard vision and Guard states).
// T05 covers PATROL and SUSPICIOUS: waypoint patrol, vision, suspicion rise and decay.
// INVESTIGATE, ALERT and SEARCH arrive in T06; guards in those modes are left untouched here.
//
// Each tick, per guard in array order: look (vision with the position at the start of the tick),
// update suspicion and mode, then move. A SUSPICIOUS guard holds still while it can see the
// player and walks its patrol again when it cannot.
import type { Grid } from './building';
import {
  GUARD_PATROL_SPEED_UNITS,
  GUARD_VISION_HALF_ANGLE_DEG,
  GUARD_VISION_RANGE_UNITS,
  SUB,
  SUSPICION_DECAY_PER_TICK,
  SUSPICION_MAX,
  SUSPICION_RISE_BASE,
  SUSPICION_RISE_MIN,
  SUSPICION_SNEAK_DIVISOR,
} from './constants';
import { angleOf, dist2, isqrt } from './fixed';
import { canSee, type Target } from './los';
import { tileCentre } from './run';
import { GuardMode, type GuardState, type RunState, type SimEvent } from './types';

/**
 * Suspicion gained in one tick of seeing the player at distUnits:
 * max(SUSPICION_RISE_MIN, SUSPICION_RISE_BASE − whole tiles), divided by
 * SUSPICION_SNEAK_DIVISOR (truncated) while sneaking.
 */
export function suspicionRise(distUnits: number, sneaking: boolean): number {
  const tiles = Math.trunc(distUnits / SUB);
  const rise = Math.max(SUSPICION_RISE_MIN, SUSPICION_RISE_BASE - tiles);
  return sneaking ? Math.trunc(rise / SUSPICION_SNEAK_DIVISOR) : rise;
}

/** True if this guard can see the target (range, cone, line of sight). */
export function guardSees(g: Grid, guard: GuardState, t: Target): boolean {
  return canSee(g, guard, t, GUARD_VISION_RANGE_UNITS, GUARD_VISION_HALF_ANGLE_DEG);
}

/**
 * Apply one tick of suspicion: rise while seen, decay while unseen, clamped to 0–SUSPICION_MAX.
 * distUnits is only read when seen.
 */
export function updateSuspicion(
  guard: GuardState,
  seen: boolean,
  distUnits: number,
  sneaking: boolean,
): void {
  const next = seen
    ? guard.suspicion + suspicionRise(distUnits, sneaking)
    : guard.suspicion - SUSPICION_DECAY_PER_TICK;
  guard.suspicion = Math.max(0, Math.min(SUSPICION_MAX, next));
}

/**
 * Move a guard up to `speed` units straight toward (tx, ty), facing the direction of travel.
 * Snaps onto the target when it is within reach. Returns true if the guard is now on the target.
 */
export function moveToward(guard: GuardState, tx: number, ty: number, speed: number): boolean {
  const dx = tx - guard.x;
  const dy = ty - guard.y;
  if (dx === 0 && dy === 0) return true;
  guard.facing = angleOf(dx, dy);
  const d2 = dx * dx + dy * dy;
  if (d2 <= speed * speed) {
    guard.x = tx;
    guard.y = ty;
    return true;
  }
  const len = isqrt(d2); // ≥ speed, so each axis step is at most speed
  guard.x += Math.trunc((dx * speed) / len);
  guard.y += Math.trunc((dy * speed) / len);
  return false;
}

/**
 * One tick of waypoint patrol at patrol speed. Waypoints are tile coordinates; the guard walks to
 * each tile centre in order and loops back to the first. On arrival it targets the next waypoint
 * from the following tick. A single waypoint means standing guard there.
 */
export function patrolStep(
  guard: GuardState,
  patrol: readonly (readonly [number, number])[],
): void {
  const wp = patrol[guard.patrolIndex];
  if (wp === undefined) return;
  const arrived = moveToward(guard, tileCentre(wp[0]), tileCentre(wp[1]), GUARD_PATROL_SPEED_UNITS);
  if (arrived && patrol.length > 1) guard.patrolIndex = (guard.patrolIndex + 1) % patrol.length;
}

/**
 * Run every guard for one tick (step.ts, after cameras). `sneaking` is the sneak button this
 * tick, held while moving or standing still. Pushes a guard-mode event for each mode change.
 */
export function updateGuards(s: RunState, sneaking: boolean, events: SimEvent[]): void {
  const p = s.player;
  for (let i = 0; i < s.guards.length; i++) {
    const guard = s.guards[i];
    const def = s.building.guards[i];
    if (guard === undefined || def === undefined) continue;
    if (guard.mode !== GuardMode.Patrol && guard.mode !== GuardMode.Suspicious) continue;

    const seen = guardSees(s, guard, p);
    const dist = seen ? isqrt(dist2(guard.x, guard.y, p.x, p.y)) : 0;
    updateSuspicion(guard, seen, dist, sneaking);

    const mode = guard.suspicion > 0 ? GuardMode.Suspicious : GuardMode.Patrol;
    if (mode !== guard.mode) {
      guard.mode = mode;
      events.push({ type: 'guard-mode', guard: i, mode });
    }
    if (!(seen && mode === GuardMode.Suspicious)) patrolStep(guard, def.patrol);
  }
}
