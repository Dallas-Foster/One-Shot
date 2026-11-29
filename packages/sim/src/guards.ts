// Guards (docs/spec-sim.md, Guard vision and Guard states).
// This file holds vision, suspicion, patrol and the per-tick driver; INVESTIGATE, ALERT and SEARCH
// behaviour lives in guard-states.ts. Noise and camera alarms send guards to INVESTIGATE earlier in
// the tick (noise.ts, cameras.ts).
//
// Each tick, per guard in array order: look (vision with the position at the start of the tick),
// update suspicion (any mode but ALERT), go ALERT at SUSPICION_MAX, then act for the mode.
// A SUSPICIOUS guard holds still while it can see the player and walks its patrol when it cannot.
// INVESTIGATE and SEARCH guards keep their mode while suspicion rises or falls.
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
import { dist2, isqrt } from './fixed';
import { alertStep, enterAlert, investigateStep, searchStep, setGuardMode } from './guard-states';
import { canSee, type Target } from './los';
import { followPath, moveToward, pathDone } from './path';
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
 * One tick of waypoint patrol at patrol speed. Waypoints are tile coordinates; the guard walks to
 * each tile centre in order and loops back to the first. On arrival it targets the next waypoint
 * from the following tick. A single waypoint means standing guard there. A stored path (the way
 * back after investigating or searching) is walked first.
 */
export function patrolStep(
  g: Grid,
  guard: GuardState,
  patrol: readonly (readonly [number, number])[],
): void {
  if (!pathDone(guard)) {
    followPath(g, guard, GUARD_PATROL_SPEED_UNITS);
    return;
  }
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

    const seen = guardSees(s, guard, p);
    if (guard.mode === GuardMode.Alert) {
      alertStep(s, i, seen, events);
      continue;
    }
    const dist = seen ? isqrt(dist2(guard.x, guard.y, p.x, p.y)) : 0;
    updateSuspicion(guard, seen, dist, sneaking);
    if (guard.suspicion >= SUSPICION_MAX) {
      enterAlert(s, i, events);
      alertStep(s, i, true, events);
      continue;
    }

    if (guard.mode === GuardMode.Investigate) {
      investigateStep(s, i, events);
    } else if (guard.mode === GuardMode.Search) {
      searchStep(s, i, events);
    } else {
      const mode = guard.suspicion > 0 ? GuardMode.Suspicious : GuardMode.Patrol;
      setGuardMode(guard, i, mode, events);
      if (!(seen && mode === GuardMode.Suspicious)) patrolStep(s, guard, def.patrol);
    }
  }
}
