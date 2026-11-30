// Vision cone outlines for guards and cameras, clipped where sight is blocked so the fan shows
// roughly what the viewer can see. Render-only floats: the sim decides who is actually seen.
import { blocksSight, smokeAt, type TimedTileEffect } from '@one-job/sim';

/** Distance between samples along each ray, in tiles. */
export const RAY_STEP = 0.1;

export type Blocked = (tx: number, ty: number) => boolean;

/**
 * Ray endpoints of a cone (tile units, sim axes: angle 0 = +x, 90 = +y) as a flat [x, y, …] list,
 * one point per ray from facing − halfAngle to facing + halfAngle. A ray stops at the first
 * blocked tile other than the viewer's own; a viewer standing in a blocked tile sees nothing.
 */
export function coneOutline(
  ox: number,
  oy: number,
  facingDeg: number,
  range: number,
  halfAngleDeg: number,
  rays: number,
  blocked: Blocked,
): number[] {
  const out: number[] = [];
  const ownX = Math.floor(ox);
  const ownY = Math.floor(oy);
  const blind = blocked(ownX, ownY);
  for (let i = 0; i < rays; i++) {
    const a =
      ((facingDeg - halfAngleDeg + (2 * halfAngleDeg * i) / Math.max(1, rays - 1)) * Math.PI) / 180;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let d = 0;
    if (!blind) {
      while (d < range) {
        const next = Math.min(range, d + RAY_STEP);
        const tx = Math.floor(ox + dx * next);
        const ty = Math.floor(oy + dy * next);
        if ((tx !== ownX || ty !== ownY) && blocked(tx, ty)) break;
        d = next;
      }
    }
    out.push(ox + dx * d, oy + dy * d);
  }
  return out;
}

/** Sight blockers for one floor: walls, closed doors and vault walls, plus active smoke clouds. */
export function sightBlocker(
  tiles: readonly number[],
  width: number,
  height: number,
  smoke: readonly TimedTileEffect[],
  floor: number,
): Blocked {
  return (tx, ty) => {
    if (tx < 0 || ty < 0 || tx >= width || ty >= height) return true;
    return blocksSight(tiles[ty * width + tx] ?? 1) || smokeAt(smoke, floor, tx, ty);
  };
}
