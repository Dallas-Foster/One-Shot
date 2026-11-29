import { describe, expect, it } from 'vitest';
import {
  DECOY_NOISE_TICKS,
  DRILL_TICKS,
  NOISE_DECOY_RADIUS_UNITS,
  NOISE_DRILL_RADIUS_UNITS,
  NOISE_RUN_RADIUS_UNITS,
  NOISE_WALK_RADIUS_UNITS,
} from '../src/constants';
import { emitsNow, footstepNoise, hearNoise, timedNoises, updateNoise } from '../src/noise';
import { Dir, Gait, GuardMode, type RunState, type SimEvent } from '../src/types';
import { OPEN_ROOM, centre, guardAt, guardRun, inputOf, placePlayer, run } from './helpers';

const W = 15;

/** Ticks (0-based) on which a noise event was pushed while holding one input. */
function noiseTicks(s: RunState, input: number, n: number): number[] {
  const out: number[] = [];
  for (let t = 0; t < n; t++) {
    if (run(s, input, 1).some((e) => e.type === 'noise')) out.push(t);
  }
  return out;
}

function quietRoom(): RunState {
  const s = guardRun(OPEN_ROOM, []);
  placePlayer(s, 1, 2, 4);
  return s;
}

describe('footsteps', () => {
  it('maps gaits to radius and interval; still and sneak are silent', () => {
    expect(footstepNoise(Gait.Run)).toEqual({ radius: NOISE_RUN_RADIUS_UNITS, interval: 10 });
    expect(footstepNoise(Gait.Walk)).toEqual({ radius: NOISE_WALK_RADIUS_UNITS, interval: 20 });
    expect(footstepNoise(Gait.Sneak)).toBeNull();
    expect(footstepNoise(Gait.Still)).toBeNull();
  });

  it('running is heard every 10 ticks, walking every 20, sneaking never', () => {
    expect(noiseTicks(quietRoom(), inputOf({ dir: Dir.E, run: true }), 30)).toEqual([0, 10, 20]);
    expect(noiseTicks(quietRoom(), inputOf({ dir: Dir.E }), 45)).toEqual([0, 20, 40]);
    expect(noiseTicks(quietRoom(), inputOf({ dir: Dir.E, sneak: true }), 60)).toEqual([]);
  });

  it('pushes a footstep event then a noise event at the player', () => {
    const s = quietRoom();
    const events = run(s, inputOf({ dir: Dir.E, run: true }), 1);
    const at = { floor: 1, x: s.player.x, y: s.player.y };
    expect(events).toEqual([
      { type: 'footstep', ...at, gait: Gait.Run },
      { type: 'noise', ...at, radius: NOISE_RUN_RADIUS_UNITS },
    ]);
  });

  it('a quiet spell lets the next step be heard at once; speeding up shortens the wait', () => {
    const s = quietRoom();
    run(s, inputOf({ dir: Dir.E }), 5); // heard at tick 0, next walk noise due in 15
    expect(noiseTicks(s, inputOf({ dir: Dir.S, run: true }), 12)).toEqual([10]);
    run(s, inputOf(), 10);
    expect(noiseTicks(s, inputOf({ dir: Dir.W }), 1)).toEqual([0]);
  });

  it('bumping into a wall makes no footsteps', () => {
    const s = quietRoom();
    placePlayer(s, 1, 1, 4);
    s.player.x = centre(1) - 200; // touching the west wall
    expect(noiseTicks(s, inputOf({ dir: Dir.W, run: true }), 30)).toEqual([]);
  });
});

describe('timed sources', () => {
  it('emitsNow is true at 0, interval, 2 × interval …', () => {
    expect([0, 1, 29, 30, 60, 61, -30].map((e) => emitsNow(e, 30))).toEqual([
      true,
      false,
      false,
      true,
      true,
      false,
      false,
    ]);
  });

  it('decoys sound every 30 ticks from landing; the drill every 15 from the start', () => {
    const s = quietRoom();
    const decoy = { floor: 0, x: 4, y: 3, ticks: DECOY_NOISE_TICKS };
    s.decoys = [decoy];
    const decoyNoise = { floor: 0, x: centre(4), y: centre(3), radius: NOISE_DECOY_RADIUS_UNITS };
    expect(timedNoises(s)).toEqual([decoyNoise]);
    decoy.ticks = DECOY_NOISE_TICKS - 1;
    expect(timedNoises(s)).toEqual([]);
    decoy.ticks = DECOY_NOISE_TICKS - 30;
    expect(timedNoises(s)).toEqual([decoyNoise]);
    decoy.ticks = 0;
    expect(timedNoises(s)).toEqual([]);

    const vb = s.building.vault;
    const drillNoise = { floor: vb.floor, x: centre(vb.doorX), y: centre(vb.doorY) };
    s.vault.drillTicks = DRILL_TICKS;
    expect(timedNoises(s)).toEqual([{ ...drillNoise, radius: NOISE_DRILL_RADIUS_UNITS }]);
    s.vault.drillTicks = DRILL_TICKS - 7;
    expect(timedNoises(s)).toEqual([]);
    s.vault.drillTicks = DRILL_TICKS - 15;
    expect(timedNoises(s)).toHaveLength(1);
  });
});

describe('hearing', () => {
  it('sends guards on the same floor within the radius (inclusive) to investigate', () => {
    const s = guardRun(OPEN_ROOM, [
      { id: 'near', floor: 0, patrol: [[2, 4]], facing: 0 },
      { id: 'edge', floor: 0, patrol: [[8, 4]], facing: 0 },
      { id: 'far', floor: 0, patrol: [[9, 4]], facing: 0 },
      { id: 'upstairs', floor: 1, patrol: [[5, 4]], facing: 0 },
      { id: 'chasing', floor: 0, patrol: [[4, 4]], facing: 0 },
    ]);
    guardAt(s, 4).mode = GuardMode.Alert;
    const events: SimEvent[] = [];
    hearNoise(s, { floor: 0, x: centre(5), y: centre(4), radius: 3000 }, events);
    expect(s.guards.map((g) => g.mode)).toEqual([
      GuardMode.Investigate,
      GuardMode.Investigate,
      GuardMode.Patrol,
      GuardMode.Patrol,
      GuardMode.Alert,
    ]);
    expect(guardAt(s, 0)).toMatchObject({
      targetX: centre(5),
      targetY: centre(4),
      timer: 0,
      path: [4 * W + 3, 4 * W + 4, 4 * W + 5],
      pathIndex: 0,
    });
    expect(events).toEqual([
      { type: 'guard-mode', guard: 0, mode: GuardMode.Investigate },
      { type: 'guard-mode', guard: 1, mode: GuardMode.Investigate },
    ]);
  });

  it('a one-off noise passed in is announced and heard', () => {
    const s = guardRun(OPEN_ROOM, [{ id: 'g', floor: 0, patrol: [[2, 4]], facing: 0 }]);
    const events: SimEvent[] = [];
    updateNoise(s, [{ floor: 0, x: centre(3), y: centre(4), radius: 1000 }], events);
    expect(events).toEqual([
      { type: 'noise', floor: 0, x: centre(3), y: centre(4), radius: 1000 },
      { type: 'guard-mode', guard: 0, mode: GuardMode.Investigate },
    ]);
  });
});

describe('scenario: running near a guard', () => {
  /** Guard at (2, 4) facing west; the player 2 tiles behind it, moving east (away). */
  function behindGuard(): RunState {
    const s = guardRun(OPEN_ROOM, [{ id: 'g', floor: 0, patrol: [[2, 4]], facing: 180 }]);
    placePlayer(s, 0, 4, 4);
    return s;
  }

  it('running triggers INVESTIGATE toward the noise', () => {
    const s = behindGuard();
    const events = run(s, inputOf({ dir: Dir.E, run: true }), 1);
    expect(events).toContainEqual({ type: 'guard-mode', guard: 0, mode: GuardMode.Investigate });
    const g = guardAt(s, 0);
    expect(g).toMatchObject({
      mode: GuardMode.Investigate,
      targetX: s.player.x,
      targetY: centre(4),
    });
    expect(g.path[g.path.length - 1]).toBe(4 * W + 4);
    expect(g.x).toBeGreaterThan(centre(2)); // already walking toward it
    expect(g.suspicion).toBe(0); // heard, not seen
  });

  it('walking (1.5 tiles) and sneaking at the same distance are not heard', () => {
    const walk = behindGuard();
    run(walk, inputOf({ dir: Dir.E }), 40);
    expect(guardAt(walk, 0).mode).toBe(GuardMode.Patrol);
    const sneak = behindGuard();
    run(sneak, inputOf({ dir: Dir.E, sneak: true }), 40);
    expect(guardAt(sneak, 0).mode).toBe(GuardMode.Patrol);
  });
});
