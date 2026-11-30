// Which animation clip an actor plays (docs/spec-client.md, Characters: idle/walk/run/sneak chosen
// from speed) and how fast. Render-only maths on views; nothing here feeds back into the sim.
import {
  Gait,
  InteractKind,
  RunStatus,
  SUB,
  TICK_HZ,
  type GaitCode,
  type RunView,
} from '@one-job/sim';

export type ClipName = 'idle' | 'walk' | 'run' | 'sneak' | 'interact' | 'caught';
export const CLIP_NAMES: readonly ClipName[] = [
  'idle',
  'walk',
  'run',
  'sneak',
  'interact',
  'caught',
];

/** Tiles per second at which each moving clip's feet do not slide (matches tools/assets anims). */
export const CLIP_TILES_PER_SECOND: Readonly<Record<ClipName, number>> = {
  idle: 0,
  walk: 3,
  run: 5,
  sneak: 1.5,
  interact: 0,
  caught: 0,
};

/** Speed bands for actors with no gait (guards, police), in tiles per second. */
export const IDLE_BELOW = 0.25;
export const SNEAK_BELOW = 1.2;
export const RUN_FROM = 3.4;

type Pos = { floor: number; x: number; y: number };

/** Tiles per second between two consecutive views (0 across a floor change). */
export function speedOf(prev: Pos | undefined, cur: Pos): number {
  if (prev === undefined || prev.floor !== cur.floor) return 0;
  return (Math.hypot(cur.x - prev.x, cur.y - prev.y) * TICK_HZ) / SUB;
}

/** Guards and police: the clip comes from speed alone. */
export function clipForSpeed(tilesPerSecond: number): ClipName {
  if (tilesPerSecond < IDLE_BELOW) return 'idle';
  if (tilesPerSecond < SNEAK_BELOW) return 'sneak';
  if (tilesPerSecond < RUN_FROM) return 'walk';
  return 'run';
}

/**
 * The player: caught and interacting win; otherwise the sim's gait says what the legs do (bags slow
 * the player down, so speed alone would mistake a loaded walk for a sneak).
 */
export function clipForPlayer(v: RunView, tilesPerSecond: number): ClipName {
  if (v.status === RunStatus.Caught) return 'caught';
  const it = v.player.interact;
  const busy = it.kind !== InteractKind.None && (it.total > 0 || it.kind === InteractKind.Lock);
  if (busy && tilesPerSecond < IDLE_BELOW) return 'interact';
  const gait: GaitCode = v.player.gait;
  if (gait === Gait.Still || tilesPerSecond < IDLE_BELOW) return 'idle';
  if (gait === Gait.Sneak) return 'sneak';
  if (gait === Gait.Run) return 'run';
  return 'walk';
}

/** Playback rate so the feet match the ground speed, kept within a sane range. */
export function timeScaleFor(clip: ClipName, tilesPerSecond: number): number {
  const nominal = CLIP_TILES_PER_SECOND[clip];
  if (nominal === 0) return 1;
  return Math.min(1.8, Math.max(0.5, tilesPerSecond / nominal));
}

/** Ease a smoothed speed towards a new sample so the clip does not flicker on single ticks. */
export function smoothSpeed(prev: number, sample: number, dtMs: number): number {
  const k = 1 - Math.exp(-dtMs / 90);
  return prev + (sample - prev) * k;
}
