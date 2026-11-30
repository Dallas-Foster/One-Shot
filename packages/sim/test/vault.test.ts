import { describe, expect, it } from 'vitest';
import {
  DRILL_TICKS,
  HEAT_DRILL,
  LOCK_MISS_LOCKOUT_TICKS,
  NOISE_DRILL_RADIUS_UNITS,
  NOISE_LOCK_MISS_RADIUS_UNITS,
} from '../src/constants';
import { findTarget } from '../src/interact';
import { createRun, tileCentre } from '../src/run';
import { step } from '../src/step';
import { getView } from '../src/view';
import {
  atVaultDoor,
  lockArc,
  lockHalfArc,
  lockHit,
  ringDistance,
  ringSpeed,
  turnRing,
} from '../src/vault';
import { Dir, GuardMode, InteractKind, Tile, type RunState, type SimEvent } from '../src/types';
import { inputOf, placePlayer, run, tinyBuilding } from './helpers';

const idle = inputOf();
const tap = inputOf({ interact: true });
const drill = inputOf({ interact: true, run: true });

/** Tiny building without guards or cameras; the player stands at the vault door (5, 4), floor 1. */
function vaultRun(): RunState {
  const b = tinyBuilding();
  b.guards = [];
  b.cameras = [];
  const s = createRun(b, { seed: 1, entry: 0, unlockedFloors: 2, mode: 'ranked' });
  placePlayer(s, 1, 5, 4);
  return s;
}

/** True if a press now would hit the current ring. */
function lined(s: RunState): boolean {
  const v = s.vault;
  return lockHit(v.ring, lockArc(s.building.vault.code, v.stage), lockHalfArc(v.stage));
}

/** Idle until the current ring's arc is over the marker (at most one turn). */
function waitForArc(s: RunState): void {
  for (let i = 0; i < 70 && !lined(s); i++) step(s, idle);
  expect(lined(s)).toBe(true);
}

const checks = (events: SimEvent[]) => events.filter((e) => e.type === 'lock-check');

describe('lock helpers', () => {
  it('measures ring distance the short way round', () => {
    expect(ringDistance(10, 10)).toBe(0);
    expect(ringDistance(350, 10)).toBe(20);
    expect(ringDistance(0, 180)).toBe(180);
    expect(ringDistance(5, 300)).toBe(65);
  });

  it('places each green arc from the building code', () => {
    expect([0, 1, 2].map((n) => lockArc([12, 47, 83], n))).toEqual([43, 169, 298]);
    expect(lockArc([99, 0, 50], 0)).toBe(356);
    expect([0, 1, 2].map(lockHalfArc)).toEqual([20, 16, 14]);
  });

  it('turns faster on each ring and reverses on the middle one', () => {
    expect([0, 1, 2].map(ringSpeed)).toEqual([6, -8, 10]);
    expect(turnRing(358, 6)).toBe(4);
    expect(turnRing(3, -8)).toBe(355);
  });

  it('hits when the arc covers the marker at the top, edges included', () => {
    expect(lockHit(0, 0, 20)).toBe(true);
    expect(lockHit(297, 43, 20)).toBe(true); // arc centre at 340: 20 short of the marker
    expect(lockHit(296, 43, 20)).toBe(false);
    expect(lockHit(337, 43, 20)).toBe(true); // centre at 20, just past
    expect(lockHit(338, 43, 20)).toBe(false);
  });
});

describe('vault reached', () => {
  it('fires once, the first tick the player is in reach of the door', () => {
    const s = vaultRun();
    placePlayer(s, 1, 5, 6);
    expect(atVaultDoor(s)).toBe(false);
    run(s, inputOf({ dir: Dir.N }), 9); // y 6500 → 5600: 2.1 tiles from the door centre
    expect(s.vault.reached).toBe(false);
    const events = run(s, inputOf({ dir: Dir.N }), 12); // reach is 1 tile: y ≤ 4500 on tick 20
    expect(events.filter((e) => e.type === 'vault-reached')).toHaveLength(1);
    expect(s.splits.vaultReached).toBe(20);
    expect(s.vault.reached).toBe(true);
  });
});

describe('vault lock', () => {
  it('turns the ring 6° a tick, only while the player is at the door', () => {
    const s = vaultRun();
    run(s, idle, 10);
    expect(s.vault.ring).toBe(60);
    placePlayer(s, 1, 5, 6); // out of reach
    run(s, idle, 10);
    expect(s.vault.ring).toBe(60);
  });

  it('opens after three rings, each starting still and turning the other way; silent', () => {
    const s = vaultRun();
    const all: SimEvent[] = [];
    waitForArc(s);
    let events = step(s, tap);
    all.push(...events);
    expect(checks(events)).toEqual([{ type: 'lock-check', stage: 0, hit: true }]);
    expect(s.vault).toMatchObject({ stage: 1, ring: 0 });
    run(s, idle, 2);
    expect(s.vault.ring).toBe(344); // anticlockwise, 8° a tick

    waitForArc(s);
    all.push(...step(s, tap));
    expect(s.vault).toMatchObject({ stage: 2, ring: 0, open: false });
    step(s, idle);
    expect(s.vault.ring).toBe(10);

    waitForArc(s);
    events = step(s, tap);
    all.push(...events);
    expect(checks(events)).toEqual([{ type: 'lock-check', stage: 2, hit: true }]);
    expect(events).toContainEqual({ type: 'vault-open' });
    expect(events).toContainEqual({ type: 'police-clock', ticks: 2700 });
    expect(s.vault).toMatchObject({ stage: 3, open: true });
    expect(s.tiles[1]?.[3 * 12 + 5]).toBe(Tile.OpenDoor);
    expect(s.splits.vaultOpen).toBe(s.tick);
    expect(all.some((e) => e.type === 'noise')).toBe(false);
    expect(s.heat).toBe(0);
    expect(s.clean).toBe(true);
  });

  it('reads the ring before the tick turns it, edge of the arc included', () => {
    const s = vaultRun();
    s.vault.ring = 297; // ring 0's arc (centre 43) is 20° short of the marker
    step(s, tap);
    expect(s.vault.stage).toBe(1);
    const late = vaultRun();
    late.vault.ring = 338;
    step(late, tap);
    expect(late.vault.stage).toBe(0);
  });

  it('holding interact presses only once', () => {
    const s = vaultRun();
    waitForArc(s);
    const events = run(s, tap, 120);
    expect(checks(events)).toHaveLength(1);
    expect(s.vault.stage).toBe(1);
    expect(s.player.interact.kind).toBe(InteractKind.Lock);
    // Releasing a press is not a cancel.
    expect(step(s, idle).some((e) => e.type === 'interact-cancel')).toBe(false);
    expect(s.player.interact.kind).toBe(InteractKind.None);
  });

  it('a miss keeps the ring, clunks, and stops the lock for exactly 15 ticks', () => {
    const s = vaultRun();
    const events = step(s, tap); // ring 0: the arc is 43° round, nowhere near the marker
    expect(checks(events)).toEqual([{ type: 'lock-check', stage: 0, hit: false }]);
    expect(events).toContainEqual({
      type: 'noise',
      floor: 1,
      x: tileCentre(5),
      y: tileCentre(3),
      radius: NOISE_LOCK_MISS_RADIUS_UNITS,
    });
    expect(s.vault).toMatchObject({ stage: 0, ring: 0, lockoutTicks: LOCK_MISS_LOCKOUT_TICKS });

    const early = JSON.parse(JSON.stringify(s)) as RunState;
    run(early, idle, LOCK_MISS_LOCKOUT_TICKS - 1);
    expect(checks(step(early, tap))).toEqual([]); // 15th tick after the miss: still locked
    expect(early.vault).toMatchObject({ ring: 0, lockoutTicks: 0, stage: 0 });

    run(s, idle, LOCK_MISS_LOCKOUT_TICKS);
    expect(s.vault).toMatchObject({ ring: 0, lockoutTicks: 0 });
    expect(checks(step(s, tap))).toHaveLength(1); // 16th tick: accepted (another miss)
  });

  it('a miss sends a nearby guard to investigate the door', () => {
    const b = tinyBuilding();
    b.cameras = [];
    const s = createRun(b, { seed: 1, entry: 0, unlockedFloors: 2, mode: 'ranked' });
    const g = s.guards[0];
    if (g === undefined) throw new Error('tiny building has no guard');
    g.floor = 1; // two tiles from the door, well inside the clunk
    g.x = tileCentre(7);
    g.y = tileCentre(5);
    placePlayer(s, 1, 5, 4);
    step(s, tap);
    expect(g.mode).toBe(GuardMode.Investigate);
  });

  it('shows the ring, its arc and its spin in the view', () => {
    const s = vaultRun();
    step(s, idle);
    expect(getView(s).vault).toMatchObject({ ring: 6, spin: 6, arc: 43, halfArc: 20, stage: 0 });
    step(s, tap); // a miss: the lock stands still
    expect(getView(s).vault.spin).toBe(0);
    placePlayer(s, 1, 5, 6);
    s.vault.lockoutTicks = 0;
    expect(getView(s).vault.spin).toBe(0); // away from the door
    placePlayer(s, 1, 5, 4);
    s.vault.stage = 1;
    expect(getView(s).vault).toMatchObject({ spin: -8, arc: 169, halfArc: 16 });
  });

  it('is not a press target once the vault is open, or away from the door', () => {
    const s = vaultRun();
    expect(findTarget(s)).toEqual({ kind: InteractKind.Lock, index: 0 });
    s.vault.open = true;
    expect(findTarget(s)).toBeNull();
    s.vault.open = false;
    placePlayer(s, 1, 5, 6);
    expect(findTarget(s)).toBeNull();
  });
});

describe('vault drill', () => {
  it('Shift+E starts the drill: Heat +30, 450 ticks of drill noise, then the vault opens', () => {
    const s = vaultRun();
    const start = step(s, drill);
    expect(start).toContainEqual({ type: 'drill-start' });
    expect(start).toContainEqual({ type: 'heat', heat: HEAT_DRILL, delta: HEAT_DRILL });
    expect(s.heat).toBe(30);
    expect(s.vault.drillTicks).toBe(DRILL_TICKS);
    expect(s.player.interact.kind).toBe(InteractKind.Drill);
    expect(checks(start)).toEqual([]);

    // The drill runs on its own: walk away and wait.
    const events = [...start, ...run(s, inputOf({ dir: Dir.W }), 30)];
    events.push(...run(s, idle, DRILL_TICKS - 31));
    expect(s.vault).toMatchObject({ open: false, drillTicks: 1, ring: 0 });
    const last = step(s, idle);
    expect(last).toContainEqual({ type: 'vault-open' });
    expect(last).toContainEqual({ type: 'police-clock', ticks: 2700 - 9 * 30 });
    expect(s.splits.vaultOpen).toBe(1 + DRILL_TICKS);
    const drillNoise = events.filter(
      (e) => e.type === 'noise' && e.radius === NOISE_DRILL_RADIUS_UNITS,
    );
    expect(drillNoise).toHaveLength(30); // every 15 ticks over 450
    expect(s.clean).toBe(true); // the drill is loud, not a sighting
  });

  it('a second Shift+E does not restart the drill or add Heat; lock presses are ignored', () => {
    const s = vaultRun();
    step(s, drill);
    run(s, idle, 10);
    const events = [...step(s, drill), ...run(s, idle, 1), ...step(s, tap)];
    expect(events.some((e) => e.type === 'drill-start' || e.type === 'lock-check')).toBe(false);
    expect(s.heat).toBe(30);
    expect(s.vault.drillTicks).toBe(DRILL_TICKS - 13);
  });
});
