// Guard INVESTIGATE, ALERT and SEARCH (docs/spec-sim.md, Guard states).
// - INVESTIGATE: BFS path to a noise or camera-alarm spot at patrol speed, then look around for
//   INVESTIGATE_LOOK_TICKS (timer > 0 while looking), then back to the patrol route.
// - ALERT: chase the player at chase speed. targetX/Y holds the last seen position and timer the
//   lost-sight countdown; ALERT_LOSE_SIGHT_TICKS unseen = SEARCH.
// - SEARCH: timer = SEARCH_TICKS; walk to the last seen position, look around until the timer runs
//   out, then PATROL with suspicion cleared.
// Returning to PATROL stores a BFS path to the current waypoint so guards walk round walls.
import { toTile } from './building';
import {
  ALERT_LOSE_SIGHT_TICKS,
  GUARD_CATCH_RADIUS_UNITS,
  GUARD_CHASE_SPEED_UNITS,
  GUARD_LOOK_TURN_DEG_PER_TICK,
  GUARD_PATROL_SPEED_UNITS,
  INVESTIGATE_LOOK_TICKS,
  SEARCH_TICKS,
  SUSPICION_MAX,
} from './constants';
import { angleOf, dist2, normDeg } from './fixed';
import { guardAlertHeat } from './heat';
import { followPath, goTo, pathDone, setPathTo } from './path';
import {
  GuardMode,
  type GuardModeCode,
  type GuardState,
  type RunState,
  type SimEvent,
} from './types';

/** Change a guard's mode, pushing a guard-mode event if it actually changed. */
export function setGuardMode(
  guard: GuardState,
  index: number,
  mode: GuardModeCode,
  events: SimEvent[],
): void {
  if (guard.mode === mode) return;
  guard.mode = mode;
  events.push({ type: 'guard-mode', guard: index, mode });
}

/** One tick of looking around: turn GUARD_LOOK_TURN_DEG_PER_TICK clockwise. */
export function lookAround(guard: GuardState): void {
  guard.facing = normDeg(guard.facing + GUARD_LOOK_TURN_DEG_PER_TICK);
}

/**
 * Send a guard to investigate (x, y) in units: from a noise or a camera alarm. ALERT guards ignore
 * it. A guard already investigating or searching re-paths to the new spot and stops looking.
 * If the spot is unreachable the guard looks around where it stands.
 */
export function startInvestigate(
  s: RunState,
  index: number,
  x: number,
  y: number,
  events: SimEvent[],
): void {
  const g = s.guards[index];
  if (g === undefined || g.mode === GuardMode.Alert) return;
  g.targetX = x;
  g.targetY = y;
  g.timer = 0;
  setPathTo(s, g, toTile(x), toTile(y));
  setGuardMode(g, index, GuardMode.Investigate, events);
}

/** INVESTIGATE for one tick: walk the path, then look around, then return to patrol. */
export function investigateStep(s: RunState, index: number, events: SimEvent[]): void {
  const g = s.guards[index];
  if (g === undefined) return;
  if (g.timer > 0) {
    lookAround(g);
    g.timer -= 1;
    if (g.timer === 0) returnToPatrol(s, index, events);
    return;
  }
  followPath(s, g, GUARD_PATROL_SPEED_UNITS);
  if (!pathDone(g)) return;
  const dx = g.targetX - g.x;
  const dy = g.targetY - g.y;
  if (dx !== 0 || dy !== 0) g.facing = angleOf(dx, dy);
  g.timer = INVESTIGATE_LOOK_TICKS;
}

/**
 * Back to the patrol route: SUSPICIOUS if suspicion is left, else PATROL, with a BFS path to the
 * current waypoint ([] if unreachable, in which case patrol walks straight there).
 */
export function returnToPatrol(s: RunState, index: number, events: SimEvent[]): void {
  const g = s.guards[index];
  const def = s.building.guards[index];
  if (g === undefined || def === undefined) return;
  g.timer = 0;
  const wp = def.patrol[g.patrolIndex];
  if (wp === undefined) {
    g.path = [];
    g.pathIndex = 0;
  } else {
    setPathTo(s, g, wp[0], wp[1]);
  }
  setGuardMode(g, index, g.suspicion > 0 ? GuardMode.Suspicious : GuardMode.Patrol, events);
}

/** Suspicion is full: ALERT, chasing from the player's current position. Heat +20 once. */
export function enterAlert(s: RunState, index: number, events: SimEvent[]): void {
  const g = s.guards[index];
  if (g === undefined) return;
  g.suspicion = SUSPICION_MAX;
  g.timer = ALERT_LOSE_SIGHT_TICKS;
  g.targetX = s.player.x;
  g.targetY = s.player.y;
  g.path = [];
  g.pathIndex = 0;
  setGuardMode(g, index, GuardMode.Alert, events);
  guardAlertHeat(s, index, events);
}

/** ALERT for one tick: track the player while seen, count down while not, chase either way. */
export function alertStep(s: RunState, index: number, seen: boolean, events: SimEvent[]): void {
  const g = s.guards[index];
  if (g === undefined) return;
  if (seen) {
    g.timer = ALERT_LOSE_SIGHT_TICKS;
    g.targetX = s.player.x;
    g.targetY = s.player.y;
  } else {
    g.timer -= 1;
    if (g.timer <= 0) {
      enterSearch(s, index, events);
      return;
    }
  }
  goTo(s, g, g.targetX, g.targetY, GUARD_CHASE_SPEED_UNITS);
}

/** Lost the player: SEARCH the last seen position (targetX/Y) for SEARCH_TICKS. */
export function enterSearch(s: RunState, index: number, events: SimEvent[]): void {
  const g = s.guards[index];
  if (g === undefined) return;
  g.timer = SEARCH_TICKS;
  setPathTo(s, g, toTile(g.targetX), toTile(g.targetY));
  setGuardMode(g, index, GuardMode.Search, events);
}

/** SEARCH for one tick: walk to the last seen spot, then look around; PATROL when time is up. */
export function searchStep(s: RunState, index: number, events: SimEvent[]): void {
  const g = s.guards[index];
  if (g === undefined) return;
  if (pathDone(g)) lookAround(g);
  else followPath(s, g, GUARD_PATROL_SPEED_UNITS);
  g.timer -= 1;
  if (g.timer > 0) return;
  g.suspicion = 0;
  returnToPatrol(s, index, events);
}

/** True if any ALERT guard on the player's floor is within the catch radius. */
export function guardCatches(s: RunState): boolean {
  const p = s.player;
  const r2 = GUARD_CATCH_RADIUS_UNITS * GUARD_CATCH_RADIUS_UNITS;
  return s.guards.some(
    (g) => g.mode === GuardMode.Alert && g.floor === p.floor && dist2(g.x, g.y, p.x, p.y) <= r2,
  );
}
