import { describe, expect, it } from 'vitest';
import { toTile } from '../src/building';
import {
  ALERT_LOSE_SIGHT_TICKS,
  GUARD_CATCH_RADIUS_UNITS,
  GUARD_CHASE_SPEED_UNITS,
  HEAT_GUARD_ALERT,
  INVESTIGATE_LOOK_TICKS,
  SEARCH_TICKS,
  SUSPICION_MAX,
} from '../src/constants';
import { guardCatches, startInvestigate } from '../src/guard-states';
import { createRun } from '../src/run';
import { step } from '../src/step';
import { Dir, GuardMode, RunStatus, type RunState, type SimEvent } from '../src/types';
import {
  OPEN_ROOM,
  centre,
  guardAt,
  guardRun,
  inputOf,
  placePlayer,
  run,
  tinyBuilding,
} from './helpers';

const W = 15;
const STILL = inputOf();
const heatDeltas = (events: SimEvent[]): number[] =>
  events.flatMap((e) => (e.type === 'heat' ? [e.delta] : []));
const modes = (events: SimEvent[]): number[] =>
  events.flatMap((e) => (e.type === 'guard-mode' ? [e.mode] : []));

/** One guard standing at (2, 4) facing east; the player starts upstairs, unseen. */
function sentry(rows: readonly string[] = OPEN_ROOM): RunState {
  return guardRun(rows, [{ id: 'g', floor: 0, patrol: [[2, 4]], facing: 0 }]);
}

describe('INVESTIGATE', () => {
  it('walks the BFS path, looks around for 90 ticks, then walks back to its post', () => {
    const s = sentry();
    const g = guardAt(s);
    const events: SimEvent[] = [];
    startInvestigate(s, 0, centre(6), centre(4), events);
    expect(g.path).toEqual([4 * W + 3, 4 * W + 4, 4 * W + 5, 4 * W + 6]);

    run(s, STILL, 66); // 4 tiles at 60 units per tick
    expect(g).toMatchObject({ mode: GuardMode.Investigate, x: centre(2) + 3960, timer: 0 });
    step(s, STILL);
    expect(g).toMatchObject({ x: centre(6), timer: INVESTIGATE_LOOK_TICKS, facing: 0 });

    run(s, STILL, INVESTIGATE_LOOK_TICKS - 1);
    expect(g).toMatchObject({ mode: GuardMode.Investigate, timer: 1, facing: 356, x: centre(6) });
    expect(step(s, STILL)).toEqual([{ type: 'guard-mode', guard: 0, mode: GuardMode.Patrol }]);
    expect(g).toMatchObject({ timer: 0, path: [4 * W + 5, 4 * W + 4, 4 * W + 3, 4 * W + 2] });

    run(s, STILL, 67);
    expect(g).toMatchObject({ mode: GuardMode.Patrol, x: centre(2), y: centre(4), facing: 180 });
  });

  it('looks around on the spot, facing the source, when the source is unreachable', () => {
    const s = sentry(OPEN_ROOM.map((row) => `${row.slice(0, 7)}1${row.slice(8)}`));
    const g = guardAt(s);
    g.facing = 180;
    startInvestigate(s, 0, centre(10), centre(4), []);
    expect(g.path).toEqual([]);
    step(s, STILL);
    expect(g).toMatchObject({ x: centre(2), facing: 0, timer: INVESTIGATE_LOOK_TICKS });
    step(s, STILL);
    expect(g.facing).toBe(4);
  });

  it('a second noise re-targets an investigating guard and stops its look-around', () => {
    const s = sentry();
    const g = guardAt(s);
    startInvestigate(s, 0, centre(3), centre(4), []);
    run(s, STILL, 20);
    expect(g.timer).toBeGreaterThan(0);
    const events: SimEvent[] = [];
    startInvestigate(s, 0, centre(3), centre(7), events);
    expect(events).toEqual([]); // still INVESTIGATE: no mode event
    expect(g).toMatchObject({
      timer: 0,
      targetY: centre(7),
      path: [5 * W + 3, 6 * W + 3, 7 * W + 3],
    });
  });
});

describe('ALERT', () => {
  it('full suspicion triggers ALERT and Heat +20, once per guard', () => {
    const s = sentry();
    placePlayer(s, 0, 4, 4); // 2 tiles in front: +8 per tick
    const toAlert = run(s, STILL, 13);
    const g = guardAt(s);
    expect(g).toMatchObject({ mode: GuardMode.Alert, suspicion: SUSPICION_MAX });
    expect(modes(toAlert)).toEqual([GuardMode.Suspicious, GuardMode.Alert]);
    expect(heatDeltas(toAlert)).toEqual([HEAT_GUARD_ALERT]);
    expect(s.heat).toBe(HEAT_GUARD_ALERT);
    expect(s.clean).toBe(false);

    // Escape upstairs: the guard loses sight, searches, and spots the player again.
    placePlayer(s, 1, 13, 1);
    const lost = run(s, STILL, ALERT_LOSE_SIGHT_TICKS);
    expect(g.mode).toBe(GuardMode.Search);
    expect(heatDeltas(lost)).toEqual([2, 2]); // +2 per 30 ALERT ticks, not another +20
    placePlayer(s, 0, toTile(g.x) + 2, toTile(g.y));
    g.facing = 0;
    const again = run(s, STILL, 1);
    expect(modes(again)).toEqual([GuardMode.Alert]); // suspicion was still high: straight to ALERT
    expect(heatDeltas(again)).toEqual([]);
    expect(s.heat).toBe(HEAT_GUARD_ALERT + 4);
  });

  it('chases at chase speed and catches within the catch radius', () => {
    const s = sentry();
    placePlayer(s, 0, 8, 4); // 6 tiles away
    guardAt(s).suspicion = SUSPICION_MAX - 1;
    run(s, STILL, 38);
    const g = guardAt(s);
    expect(g.mode).toBe(GuardMode.Alert);
    expect(s.player.x - g.x).toBe(6000 - 38 * GUARD_CHASE_SPEED_UNITS); // 680
    expect(s.status).toBe(RunStatus.Running);
    expect(step(s, STILL)).toEqual([{ type: 'caught', by: 'guard' }]);
    expect(s.status).toBe(RunStatus.Caught);
    expect(s.splits).toMatchObject({ end: 39, lossReason: 'caught' });
    expect(step(s, STILL)).toEqual([]);
  });

  it('catch radius is inclusive and only ALERT guards on the player floor catch', () => {
    const s = sentry();
    const g = guardAt(s);
    placePlayer(s, 0, 2, 4);
    s.player.x = g.x + GUARD_CATCH_RADIUS_UNITS;
    expect(guardCatches(s)).toBe(false); // PATROL
    g.mode = GuardMode.Alert;
    expect(guardCatches(s)).toBe(true);
    s.player.x += 1;
    expect(guardCatches(s)).toBe(false);
    s.player.x -= 1;
    s.player.floor = 1;
    expect(guardCatches(s)).toBe(false);
  });
});

describe('SEARCH', () => {
  it('60 ticks unseen → SEARCH the last seen spot for 150 ticks → PATROL with suspicion 0', () => {
    const s = sentry();
    placePlayer(s, 0, 6, 4);
    guardAt(s).suspicion = SUSPICION_MAX - 1;
    step(s, STILL);
    const g = guardAt(s);
    expect(g).toMatchObject({ mode: GuardMode.Alert, targetX: centre(6), targetY: centre(4) });
    placePlayer(s, 1, 13, 1);

    run(s, STILL, ALERT_LOSE_SIGHT_TICKS - 1);
    expect(g).toMatchObject({ mode: GuardMode.Alert, timer: 1 });
    expect(g.x).toBe(centre(6)); // reached the last seen spot at chase speed
    expect(run(s, STILL, 1)).toContainEqual({
      type: 'guard-mode',
      guard: 0,
      mode: GuardMode.Search,
    });
    expect(g.timer).toBe(SEARCH_TICKS);

    const facing = g.facing;
    run(s, STILL, SEARCH_TICKS - 1);
    expect(g.mode).toBe(GuardMode.Search);
    expect(g.facing).not.toBe(facing); // looking around
    expect(run(s, STILL, 1)).toContainEqual({
      type: 'guard-mode',
      guard: 0,
      mode: GuardMode.Patrol,
    });
    expect(g).toMatchObject({ suspicion: 0, timer: 0 });
    run(s, STILL, 80);
    expect(g).toMatchObject({ x: centre(2), y: centre(4), mode: GuardMode.Patrol });
  });
});

describe('scenario: clean run', () => {
  it('clean stays true and Heat 0 while the guards never see the player, even if they hear', () => {
    // Tiny building, front room: the guard patrols the next room behind a wall and a closed door.
    const s = createRun(tinyBuilding(), { seed: 3, entry: 0, unlockedFloors: 2, mode: 'ranked' });
    const legs = [
      inputOf({ dir: Dir.E, run: true }),
      inputOf({ dir: Dir.S }),
      inputOf({ dir: Dir.W, sneak: true }),
      inputOf({ dir: Dir.N, run: true }),
      inputOf({ dir: Dir.SE, run: true }),
      inputOf({ dir: Dir.NW }),
    ];
    const events: SimEvent[] = [];
    for (let t = 0; t < 3000; t++)
      events.push(...step(s, legs[Math.trunc(t / 25) % legs.length] ?? 0));
    expect(modes(events)).toContain(GuardMode.Investigate); // running next to the wall is heard
    expect(modes(events)).not.toContain(GuardMode.Alert);
    expect(events.some((e) => e.type === 'camera-alarm')).toBe(false);
    expect(s).toMatchObject({ clean: true, heat: 0, status: RunStatus.Running });
  });
});
