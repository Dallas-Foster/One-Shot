import { describe, expect, it } from 'vitest';
import {
  DIAL_LOCKOUT_TICKS,
  DRILL_TICKS,
  HEAT_DRILL,
  NOISE_DRILL_RADIUS_UNITS,
} from '../src/constants';
import { findTarget } from '../src/interact';
import { createRun } from '../src/run';
import { step } from '../src/step';
import { atVaultDoor, dialDistance, dialHit, turnDial } from '../src/vault';
import { Dir, InteractKind, Tile, type RunState, type SimEvent } from '../src/types';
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

/** Idle until the dial shows `target` (at most one full turn and a bit). */
function turnTo(s: RunState, target: number): void {
  for (let i = 0; i < 260 && s.vault.dial !== target; i++) step(s, idle);
  expect(s.vault.dial).toBe(target);
}

const clicks = (events: SimEvent[]) => events.filter((e) => e.type === 'dial-click');

describe('dial helpers', () => {
  it('measures dial distance the short way round', () => {
    expect(dialDistance(12, 12)).toBe(0);
    expect(dialDistance(10, 12)).toBe(2);
    expect(dialDistance(99, 1)).toBe(2);
    expect(dialDistance(0, 50)).toBe(50);
    expect(dialDistance(3, 97)).toBe(6);
  });

  it('a press counts within ±2 of the target, across the wrap', () => {
    expect(dialHit(10, 12)).toBe(true);
    expect(dialHit(14, 12)).toBe(true);
    expect(dialHit(9, 12)).toBe(false);
    expect(dialHit(15, 12)).toBe(false);
    expect(dialHit(98, 0)).toBe(true);
    expect(dialHit(97, 0)).toBe(false);
  });

  it('turns and wraps', () => {
    expect(turnDial(5, 1)).toBe(6);
    expect(turnDial(99, 1)).toBe(0);
    expect(turnDial(0, -1)).toBe(99);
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

describe('vault dial', () => {
  it('turns one number every 2 ticks, only while the player is at the door', () => {
    const s = vaultRun();
    run(s, idle, 24);
    expect(s.vault.dial).toBe(12);
    placePlayer(s, 1, 5, 6); // out of reach
    run(s, idle, 10);
    expect(s.vault.dial).toBe(12);
  });

  it('opens with the building code, reversing after each number; silent', () => {
    const s = vaultRun();
    const all: SimEvent[] = [];
    turnTo(s, 12);
    let events = step(s, tap);
    all.push(...events);
    expect(clicks(events)).toEqual([{ type: 'dial-click', dial: 12, stage: 1, correct: true }]);
    expect(s.vault.dialDir).toBe(-1);
    run(s, idle, 2);
    expect(s.vault.dial).toBe(11); // counting down now

    turnTo(s, 47); // 12 → 0 → 99 → 47 going down
    all.push(...step(s, tap));
    expect(s.vault).toMatchObject({ stage: 2, dialDir: 1, open: false });

    turnTo(s, 83);
    events = step(s, tap);
    all.push(...events);
    expect(events).toContainEqual({ type: 'vault-open' });
    expect(events).toContainEqual({ type: 'police-clock', ticks: 2700 });
    expect(s.vault).toMatchObject({ stage: 3, open: true });
    expect(s.tiles[1]?.[3 * 12 + 5]).toBe(Tile.OpenDoor);
    expect(s.splits.vaultOpen).toBe(s.tick);
    expect(all.some((e) => e.type === 'noise')).toBe(false);
    expect(s.heat).toBe(0);
    expect(s.clean).toBe(true);
  });

  it('accepts a press 2 numbers off', () => {
    const s = vaultRun();
    turnTo(s, 10);
    step(s, tap);
    expect(s.vault.stage).toBe(1);
  });

  it('holding interact presses only once', () => {
    const s = vaultRun();
    turnTo(s, 12);
    const events = run(s, tap, 40);
    expect(clicks(events)).toHaveLength(1);
    expect(s.vault.stage).toBe(1);
    expect(s.player.interact.kind).toBe(InteractKind.Dial);
    // Releasing a press is not a cancel.
    expect(step(s, idle).some((e) => e.type === 'interact-cancel')).toBe(false);
    expect(s.player.interact.kind).toBe(InteractKind.None);
  });

  it('a miss locks presses and the dial for exactly 30 ticks', () => {
    const s = vaultRun();
    turnTo(s, 9);
    const events = step(s, tap);
    expect(clicks(events)).toEqual([{ type: 'dial-click', dial: 9, stage: 0, correct: false }]);
    expect(events).toContainEqual({ type: 'dial-lockout' });
    expect(s.vault.lockoutTicks).toBe(DIAL_LOCKOUT_TICKS);

    const early = JSON.parse(JSON.stringify(s)) as RunState;
    run(early, idle, DIAL_LOCKOUT_TICKS - 1);
    expect(clicks(step(early, tap))).toEqual([]); // 30th tick after the miss: still locked
    expect(early.vault).toMatchObject({ dial: 9, lockoutTicks: 0, stage: 0 });

    run(s, idle, DIAL_LOCKOUT_TICKS);
    expect(s.vault).toMatchObject({ dial: 9, lockoutTicks: 0 });
    expect(clicks(step(s, tap))).toHaveLength(1); // 31st tick: accepted (another miss)
  });

  it('is not a press target once the vault is open, or away from the door', () => {
    const s = vaultRun();
    expect(findTarget(s)).toEqual({ kind: InteractKind.Dial, index: 0 });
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
    expect(clicks(start)).toEqual([]);

    // The drill runs on its own: walk away and wait.
    const events = [...start, ...run(s, inputOf({ dir: Dir.W }), 30)];
    events.push(...run(s, idle, DRILL_TICKS - 31));
    expect(s.vault).toMatchObject({ open: false, drillTicks: 1, dial: 0 });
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

  it('a second Shift+E does not restart the drill or add Heat; dial presses are ignored', () => {
    const s = vaultRun();
    step(s, drill);
    run(s, idle, 10);
    const events = [...step(s, drill), ...run(s, idle, 1), ...step(s, tap)];
    expect(events.some((e) => e.type === 'drill-start' || e.type === 'dial-click')).toBe(false);
    expect(s.heat).toBe(30);
    expect(s.vault.drillTicks).toBe(DRILL_TICKS - 13);
  });
});
