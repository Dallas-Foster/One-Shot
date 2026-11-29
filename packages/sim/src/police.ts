// Police (docs/spec-sim.md, Police clock). Runs in the police phase of step, after guards.
//
// Clock: starts the first tick the vault is open or Heat ≥ HEAT_POLICE_EARLY, with length
// POLICE_CLOCK_BASE_TICKS − POLICE_CLOCK_PER_HEAT_TICKS × Heat at that moment, and a police-clock
// event. It counts down by one on each later tick; on the tick it reaches 0, 1 + Heat ÷
// POLICE_HEAT_PER_UNIT units spawn (Heat at that moment) with a police-spawn event. The clock then
// stays at 0 and never restarts.
//
// Spawns: police spawn points on unlocked floors, nearest the player first: fewest floors away,
// then straight-line distance, then array order. Units take the points in that order, wrapping
// round if there are more units than points. Units stand on the tile centre.
//
// Pursuit: units already on the map move before the clock ticks, so new units first move on the
// tick after they spawn. In array order, each unit on the player's floor chases the player's
// position with BFS (path.ts goTo) at POLICE_SPEED_UNITS. A unit on another floor walks a BFS path
// to the nearest stairs toward the player's floor and, once inside the stairs tile, moves to the
// same (x, y) on the adjacent floor. Units path like guards: closed doors stop them.
//
// Catch: any unit on the player's floor within POLICE_CATCH_RADIUS_UNITS (checked in step.ts).
import { isFloorUnlocked, tileAt, toTile } from './building';
import {
  HEAT_POLICE_EARLY,
  POLICE_CATCH_RADIUS_UNITS,
  POLICE_CLOCK_BASE_TICKS,
  POLICE_CLOCK_PER_HEAT_TICKS,
  POLICE_HEAT_PER_UNIT,
  POLICE_SPEED_UNITS,
  POLICE_UNITS_BASE,
} from './constants';
import { dist2 } from './fixed';
import { findPathWhere, followPath, goTo, pathDone } from './path';
import { tileCentre } from './run';
import { Tile, type PoliceUnit, type RunState, type SimEvent } from './types';

/** Police clock length in ticks for a Heat value: 2,700 at 0, 2,250 at 50, 1,800 at 100. */
export function policeClockTicks(heat: number): number {
  return POLICE_CLOCK_BASE_TICKS - POLICE_CLOCK_PER_HEAT_TICKS * heat;
}

/** Units that spawn when the clock runs out at a Heat value: 1 + Heat ÷ 25. */
export function policeUnitCount(heat: number): number {
  return POLICE_UNITS_BASE + Math.trunc(heat / POLICE_HEAT_PER_UNIT);
}

/** Indices of usable police spawns (unlocked floors), nearest the player first. */
export function spawnOrder(s: RunState): number[] {
  const p = s.player;
  const key = (i: number): [number, number] => {
    const sp = s.building.policeSpawns[i];
    if (sp === undefined) return [0, 0];
    return [Math.abs(sp.floor - p.floor), dist2(tileCentre(sp.x), tileCentre(sp.y), p.x, p.y)];
  };
  const order: number[] = [];
  s.building.policeSpawns.forEach((sp, i) => {
    if (isFloorUnlocked(s, sp.floor)) order.push(i);
  });
  return order.sort((a, b) => {
    const [fa, da] = key(a);
    const [fb, db] = key(b);
    if (fa !== fb) return fa - fb;
    return da !== db ? da - db : a - b;
  });
}

/** Spawn `count` units at the spawns nearest the player. Returns how many spawned. */
export function spawnPolice(s: RunState, count: number): number {
  const order = spawnOrder(s);
  if (order.length === 0) return 0;
  for (let k = 0; k < count; k++) {
    const sp = s.building.policeSpawns[order[k % order.length] ?? 0];
    if (sp === undefined) continue;
    s.police.units.push({
      floor: sp.floor,
      x: tileCentre(sp.x),
      y: tileCentre(sp.y),
      facing: 0,
      path: [],
      pathIndex: 0,
    });
  }
  return count;
}

/** One tick for a unit on another floor: head for the nearest stairs toward the player. */
function climbToward(s: RunState, u: PoliceUnit, targetFloor: number): void {
  const up = targetFloor > u.floor;
  const stairs = up ? Tile.StairsUp : Tile.StairsDown;
  if (tileAt(s, u.floor, toTile(u.x), toTile(u.y)) === stairs) {
    u.floor += up ? 1 : -1;
    u.path = [];
    u.pathIndex = 0;
    return;
  }
  const w = s.building.floors[u.floor]?.width ?? 0;
  const end = u.path[u.path.length - 1];
  const endIsStairs =
    end !== undefined && tileAt(s, u.floor, end % w, Math.trunc(end / w)) === stairs;
  if (pathDone(u) || !endIsStairs) {
    const isStairs = (x: number, y: number): boolean => tileAt(s, u.floor, x, y) === stairs;
    u.path = findPathWhere(s, u.floor, toTile(u.x), toTile(u.y), isStairs) ?? [];
    u.pathIndex = 0;
  }
  followPath(s, u, POLICE_SPEED_UNITS);
}

/** One tick of pursuit for one unit. */
export function moveUnit(s: RunState, u: PoliceUnit): void {
  const p = s.player;
  if (u.floor === p.floor) goTo(s, u, p.x, p.y, POLICE_SPEED_UNITS);
  else climbToward(s, u, p.floor);
}

/** Police phase of step: move units, then start, count down or run out the clock. */
export function updatePolice(s: RunState, events: SimEvent[]): void {
  const police = s.police;
  for (const u of police.units) moveUnit(s, u);

  if (police.clock < 0) {
    if (!s.vault.open && s.heat < HEAT_POLICE_EARLY) return;
    police.clock = policeClockTicks(s.heat);
    events.push({ type: 'police-clock', ticks: police.clock });
    return;
  }
  if (police.spawned || police.clock === 0) return;
  police.clock -= 1;
  if (police.clock > 0) return;
  police.spawned = true;
  events.push({ type: 'police-spawn', count: spawnPolice(s, policeUnitCount(s.heat)) });
}

/** True if any police unit on the player's floor is within the catch radius. */
export function policeCatches(s: RunState): boolean {
  const p = s.player;
  const r2 = POLICE_CATCH_RADIUS_UNITS * POLICE_CATCH_RADIUS_UNITS;
  return s.police.units.some((u) => u.floor === p.floor && dist2(u.x, u.y, p.x, p.y) <= r2);
}
