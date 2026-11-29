// Noise (docs/spec-sim.md, Noise). A noise is {floor, x, y, radius} in units. Every guard on the
// same floor within the radius (straight line, walls ignored in MVP) receives a stimulus and goes
// to INVESTIGATE the source; ALERT guards ignore noise.
//
// Repeating sources and their intervals:
// - footsteps: run every NOISE_RUN_INTERVAL_TICKS, walk every NOISE_WALK_INTERVAL_TICKS, sneak
//   silent. player.noiseTicks counts down every tick; a noisy step at 0 emits and restarts it, so
//   the first step after a quiet spell is heard at once.
// - decoys: every NOISE_DECOY_INTERVAL_TICKS while active, starting on the tick it lands.
// - drill: every NOISE_DRILL_INTERVAL_TICKS while drilling, starting on the first drill tick.
// One-off noises (door, glass cut) are passed in by the systems that make them (T07, T08).
import {
  DECOY_NOISE_TICKS,
  DRILL_TICKS,
  NOISE_DECOY_INTERVAL_TICKS,
  NOISE_DECOY_RADIUS_UNITS,
  NOISE_DRILL_INTERVAL_TICKS,
  NOISE_DRILL_RADIUS_UNITS,
  NOISE_RUN_INTERVAL_TICKS,
  NOISE_RUN_RADIUS_UNITS,
  NOISE_WALK_INTERVAL_TICKS,
  NOISE_WALK_RADIUS_UNITS,
} from './constants';
import { dist2 } from './fixed';
import { startInvestigate } from './guard-states';
import { tileCentre } from './run';
import { Gait, type GaitCode, type RunState, type SimEvent } from './types';

export type Noise = { floor: number; x: number; y: number; radius: number };

/** Footstep radius and interval for a gait; null when silent (still or sneaking). */
export function footstepNoise(gait: GaitCode): { radius: number; interval: number } | null {
  if (gait === Gait.Run)
    return { radius: NOISE_RUN_RADIUS_UNITS, interval: NOISE_RUN_INTERVAL_TICKS };
  if (gait === Gait.Walk) {
    return { radius: NOISE_WALK_RADIUS_UNITS, interval: NOISE_WALK_INTERVAL_TICKS };
  }
  return null;
}

/** True on the ticks a repeating source emits: elapsed 0, interval, 2 × interval, … */
export function emitsNow(elapsed: number, interval: number): boolean {
  return elapsed >= 0 && elapsed % interval === 0;
}

/** A noise centred on a tile. */
export function tileNoise(floor: number, tx: number, ty: number, radius: number): Noise {
  return { floor, x: tileCentre(tx), y: tileCentre(ty), radius };
}

/**
 * The player's footstep noise this tick (after movement), or null. Advances player.noiseTicks.
 * Switching to a faster gait shortens the wait to that gait's interval.
 */
export function footstep(s: RunState): Noise | null {
  const p = s.player;
  if (p.noiseTicks > 0) p.noiseTicks -= 1;
  const n = footstepNoise(p.gait);
  if (n === null) return null;
  if (p.noiseTicks > n.interval) p.noiseTicks = n.interval;
  if (p.noiseTicks > 0) return null;
  p.noiseTicks = n.interval;
  return { floor: p.floor, x: p.x, y: p.y, radius: n.radius };
}

/** Noises from active decoys and the drill this tick, in that order (decoys in array order). */
export function timedNoises(s: RunState): Noise[] {
  const out: Noise[] = [];
  for (const d of s.decoys) {
    if (d.ticks > 0 && emitsNow(DECOY_NOISE_TICKS - d.ticks, NOISE_DECOY_INTERVAL_TICKS)) {
      out.push(tileNoise(d.floor, d.x, d.y, NOISE_DECOY_RADIUS_UNITS));
    }
  }
  const v = s.vault;
  const vb = s.building.vault;
  if (v.drillTicks > 0 && emitsNow(DRILL_TICKS - v.drillTicks, NOISE_DRILL_INTERVAL_TICKS)) {
    out.push(tileNoise(vb.floor, vb.doorX, vb.doorY, NOISE_DRILL_RADIUS_UNITS));
  }
  return out;
}

/** Send every non-ALERT guard on the noise's floor within its radius to investigate it. */
export function hearNoise(s: RunState, n: Noise, events: SimEvent[]): void {
  const r2 = n.radius * n.radius;
  for (let i = 0; i < s.guards.length; i++) {
    const g = s.guards[i];
    if (g === undefined || g.floor !== n.floor) continue;
    if (dist2(g.x, g.y, n.x, n.y) > r2) continue;
    startInvestigate(s, i, n.x, n.y, events);
  }
}

/**
 * Noise phase of step. `oneOff` holds noises made earlier this tick (doors, glass). Order: one-off
 * noises, footsteps, decoys, drill. Each pushes a noise event (footsteps a footstep event first)
 * and is heard by guards before the next.
 */
export function updateNoise(s: RunState, oneOff: readonly Noise[], events: SimEvent[]): void {
  const all: Noise[] = oneOff.slice();
  const step = footstep(s);
  if (step !== null) {
    all.push(step);
  }
  all.push(...timedNoises(s));
  for (const n of all) {
    if (n === step) {
      events.push({ type: 'footstep', floor: n.floor, x: n.x, y: n.y, gait: s.player.gait });
    }
    events.push({ type: 'noise', floor: n.floor, x: n.x, y: n.y, radius: n.radius });
    hearNoise(s, n, events);
  }
}
