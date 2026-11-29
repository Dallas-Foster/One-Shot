import { describe, expect, it } from 'vitest';
import {
  GUARD_PATROL_SPEED_UNITS as PATROL,
  GUARD_VISION_RANGE_UNITS as RANGE,
  SUSPICION_MAX,
} from '../src/constants';
import { cosDeg, sinDeg } from '../src/fixed';
import { guardSees, moveToward, patrolStep, suspicionRise, updateGuards } from '../src/guards';
import { hash } from '../src/hash';
import { packInput, type Input } from '../src/inputs';
import { createRun } from '../src/run';
import { step } from '../src/step';
import { GuardMode, type GuardState, type RunState, type SimEvent } from '../src/types';
import { centre, rowsBuilding } from './helpers';

const OPEN = [
  '111111111111111',
  ...Array.from({ length: 7 }, () => '100000000000001'),
  '111111111111111',
];
// Same room with a wall at (4, 4).
const WALLED = OPEN.map((row, y) => (y === 4 ? '100010000000001' : row));

const none: Input = {
  dir: 0,
  sneak: false,
  run: false,
  interact: false,
  gadget: 0,
  targetX: 0,
  targetY: 0,
};
const STILL = packInput(none);
const SNEAK_STILL = packInput({ ...none, sneak: true });

/** A run with one guard on floor 0. The player starts on floor 1, where no guard can see them. */
function arena(patrol: [number, number][], facing: number, rows = OPEN): RunState {
  const b = rowsBuilding([rows, OPEN]);
  b.entries = [{ name: 'E', floor: 1, x: 13, y: 1 }];
  b.guards = [{ id: 'g', floor: 0, patrol, facing }];
  return createRun(b, { seed: 1, entry: 0, unlockedFloors: 2, mode: 'dry' });
}

function guard0(s: RunState): GuardState {
  const g = s.guards[0];
  if (g === undefined) throw new Error('no guard');
  return g;
}

/** Guard standing at (2, 4) facing east, player placed at an offset in units from the guard. */
function sentry(dx: number, dy: number, rows = OPEN): RunState {
  const s = arena([[2, 4]], 0, rows);
  s.player.floor = 0;
  s.player.x = centre(2) + dx;
  s.player.y = centre(4) + dy;
  return s;
}

const offset = (deg: number, dist: number): [number, number] => [
  Math.trunc((cosDeg(deg) * dist) / 1000),
  Math.trunc((sinDeg(deg) * dist) / 1000),
];

describe('guard vision', () => {
  it('sees the player inside the cone', () => {
    expect(guardSees(...sentryArgs(sentry(3000, 0)))).toBe(true);
    expect(guardSees(...sentryArgs(sentry(...offset(30, 5000))))).toBe(true);
    expect(guardSees(...sentryArgs(sentry(RANGE, 0)))).toBe(true);
  });

  it('does not see the player behind a wall', () => {
    expect(guardSees(...sentryArgs(sentry(4000, 0)))).toBe(true);
    expect(guardSees(...sentryArgs(sentry(4000, 0, WALLED)))).toBe(false);
  });

  it('does not see the player at 46° (sees at 44° and 45°)', () => {
    expect(guardSees(...sentryArgs(sentry(...offset(44, 4000))))).toBe(true);
    expect(guardSees(...sentryArgs(sentry(...offset(-44, 3000))))).toBe(true);
    expect(guardSees(...sentryArgs(sentry(2828, 2828)))).toBe(true);
    expect(guardSees(...sentryArgs(sentry(...offset(46, 4000))))).toBe(false);
    expect(guardSees(...sentryArgs(sentry(...offset(-46, 3000))))).toBe(false);
  });

  it('does not see beyond range, behind, or on another floor', () => {
    expect(guardSees(...sentryArgs(sentry(RANGE + 1, 0)))).toBe(false);
    const behind = sentry(-1000, 0);
    behind.player.x = centre(1);
    expect(guardSees(...sentryArgs(behind))).toBe(false);
    const other = sentry(3000, 0);
    other.player.floor = 1;
    expect(guardSees(...sentryArgs(other))).toBe(false);
  });
});

function sentryArgs(s: RunState): Parameters<typeof guardSees> {
  return [s, guard0(s), s.player];
}

describe('suspicionRise', () => {
  it('is max(2, 10 − whole tiles), halved (truncated) while sneaking', () => {
    expect(suspicionRise(2000, false)).toBe(8);
    expect(suspicionRise(8000, false)).toBe(2);
    expect(suspicionRise(2000, true)).toBe(4);
    expect(suspicionRise(8000, true)).toBe(1);
    expect(suspicionRise(2999, false)).toBe(8); // whole tiles, truncated
    expect(suspicionRise(0, false)).toBe(10);
    expect(suspicionRise(5000, true)).toBe(2); // 5 / 2 truncated
    expect(suspicionRise(20_000, false)).toBe(2);
  });
});

describe('suspicion in step', () => {
  it('rises 8 per tick at 2 tiles and turns the guard SUSPICIOUS with one event', () => {
    const s = sentry(2000, 0);
    const events = step(s, STILL);
    expect(guard0(s).suspicion).toBe(8);
    expect(guard0(s).mode).toBe(GuardMode.Suspicious);
    expect(events).toEqual([{ type: 'guard-mode', guard: 0, mode: GuardMode.Suspicious }]);
    expect(step(s, STILL)).toEqual([]);
    expect(guard0(s).suspicion).toBe(16);
  });

  it('rises half as fast while sneaking, even standing still', () => {
    const s = sentry(2000, 0);
    step(s, SNEAK_STILL);
    step(s, SNEAK_STILL);
    expect(guard0(s).suspicion).toBe(8);
  });

  it('rises 4 per tick at the 6-tile range edge and not at all at 8 tiles (out of range)', () => {
    const edge = sentry(RANGE, 0);
    step(edge, STILL);
    expect(guard0(edge).suspicion).toBe(4);
    const far = sentry(8000, 0);
    step(far, STILL);
    expect(guard0(far).suspicion).toBe(0);
    expect(guard0(far).mode).toBe(GuardMode.Patrol);
  });

  it('falls 1 per tick unseen and returns to PATROL at 0', () => {
    const s = sentry(4000, 0, WALLED);
    const g = guard0(s);
    g.suspicion = 3;
    g.mode = GuardMode.Suspicious;
    expect(step(s, STILL)).toEqual([]);
    expect(g.suspicion).toBe(2);
    step(s, STILL);
    expect(step(s, STILL)).toEqual([{ type: 'guard-mode', guard: 0, mode: GuardMode.Patrol }]);
    expect(g.suspicion).toBe(0);
    step(s, STILL);
    expect(g.suspicion).toBe(0);
  });

  it('caps at SUSPICION_MAX (ALERT comes in T06)', () => {
    const s = sentry(2000, 0);
    guard0(s).suspicion = SUSPICION_MAX - 2;
    guard0(s).mode = GuardMode.Suspicious;
    step(s, STILL);
    step(s, STILL);
    expect(guard0(s).suspicion).toBe(SUSPICION_MAX);
  });

  it('leaves guards in other modes alone', () => {
    const s = sentry(2000, 0);
    guard0(s).mode = GuardMode.Investigate;
    const before = { ...guard0(s) };
    step(s, STILL);
    expect(guard0(s)).toEqual(before);
  });
});

describe('patrol', () => {
  it('walks to each waypoint at patrol speed facing the way it moves, then loops', () => {
    const s = arena(
      [
        [2, 4],
        [8, 4],
        [8, 6],
      ],
      90,
    );
    const g = guard0(s);
    const h0 = hash(s);
    step(s, STILL);
    expect(g).toMatchObject({ x: centre(2) + PATROL, y: centre(4), facing: 0, patrolIndex: 1 });
    expect(hash(s)).not.toBe(h0); // guard state is in the hash
    for (let t = 1; t < 100; t++) step(s, STILL); // 6 tiles at 60 units/tick = 100 ticks
    expect(g).toMatchObject({ x: centre(8), y: centre(4), patrolIndex: 2 });
    step(s, STILL);
    expect(g).toMatchObject({ x: centre(8), y: centre(4) + PATROL, facing: 90 });
    for (let t = 1; t < 34; t++) step(s, STILL); // 2 tiles: 33 full steps then a snap
    expect(g).toMatchObject({ x: centre(8), y: centre(6), patrolIndex: 0 });
    step(s, STILL);
    expect(g.facing).toBe(198); // toward (2, 4): 180° + atan(1/3) ≈ 198.4°
    expect(g.mode).toBe(GuardMode.Patrol);
  });

  it('moves diagonally with truncated per-axis steps', () => {
    const g = guard0(
      arena(
        [
          [2, 2],
          [5, 5],
        ],
        0,
      ),
    );
    expect(moveToward(g, centre(5), centre(5), PATROL)).toBe(false);
    expect(g).toMatchObject({ x: centre(2) + 42, y: centre(2) + 42, facing: 45 });
  });

  it('faces the nearest whole degree for off-axis legs', () => {
    const g = guard0(
      arena(
        [
          [2, 2],
          [6, 3],
        ],
        0,
      ),
    );
    moveToward(g, centre(6), centre(3), PATROL);
    expect(g.facing).toBe(14); // atan(1/4) ≈ 14.04°
  });

  it('a single waypoint means standing guard with the authored facing', () => {
    const s = arena([[2, 4]], 135);
    for (let t = 0; t < 50; t++) step(s, STILL);
    expect(guard0(s)).toMatchObject({ x: centre(2), y: centre(4), facing: 135, patrolIndex: 0 });
  });

  it('patrolStep does nothing for an out-of-range index', () => {
    const g = guard0(arena([[2, 4]], 0));
    g.patrolIndex = 5;
    patrolStep(g, [[2, 4]]);
    expect(g).toMatchObject({ x: centre(2), y: centre(4) });
  });

  it('a SUSPICIOUS guard holds still while it sees the player, and walks on when it does not', () => {
    const s = arena(
      [
        [2, 4],
        [8, 4],
      ],
      0,
    );
    s.player.floor = 0;
    s.player.x = centre(6);
    s.player.y = centre(4);
    const events: SimEvent[] = [];
    updateGuards(s, false, events);
    expect(guard0(s)).toMatchObject({ x: centre(2), mode: GuardMode.Suspicious, suspicion: 6 });
    s.player.floor = 1;
    updateGuards(s, false, events);
    expect(guard0(s)).toMatchObject({ x: centre(2) + PATROL, suspicion: 5 });
  });
});
