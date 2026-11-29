// Interpolation between the previous and current RunView for smooth rendering at any frame rate.
// Render-only: these floats never go back into the sim.

export type Pose = { floor: number; x: number; y: number; facing: number };

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Interpolate degrees the short way round; the result is in [0, 360). */
export function lerpAngleDeg(a: number, b: number, t: number): number {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return (((a + d * t) % 360) + 360) % 360;
}

/** Pose between prev and cur. No prev, or a floor change, shows cur as it is. */
export function lerpPose(prev: Pose | undefined, cur: Pose, alpha: number): Pose {
  if (prev === undefined || prev.floor !== cur.floor) return { ...cur };
  return {
    floor: cur.floor,
    x: lerp(prev.x, cur.x, alpha),
    y: lerp(prev.y, cur.y, alpha),
    facing: lerpAngleDeg(prev.facing, cur.facing, alpha),
  };
}
