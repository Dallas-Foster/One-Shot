// Building blocks for the masks. Mask space is the head bone's local space: y up from the base of
// the skull (the head runs y −0.01 to 0.17), the face looks along +z, +x is the wearer's left.
import { rotY, type V3 } from '../lib/mat';
import { MeshBuilder, shade, type ColorFn, type Rgb, type Ring } from '../lib/mesh';

/** Face-centre angle in degrees for loft side i of n: 0 = front (+z), positive towards +x. */
export function sideAngle(side: number, sides: number, startDeg = -180, arc = 360): number {
  return startDeg + ((side + 0.5) * arc) / sides;
}

/** Rings that wrap the head with a margin (m) and an extra crown height (lift). */
export function shellRings(m = 0.008, lift = 0): Ring[] {
  const base: [number, number, number][] = [
    [-0.035, 0.058, 0.064],
    [-0.005, 0.07, 0.077],
    [0.03, 0.08, 0.086],
    [0.06, 0.085, 0.091],
    [0.09, 0.086, 0.092],
    [0.12, 0.083, 0.089],
    [0.15, 0.071, 0.077],
    [0.172 + lift * 0.6, 0.05, 0.055],
    [0.186 + lift, 0.018, 0.02],
  ];
  return base.map(([y, rx, rz]) => ({ y, rx: rx + m, rz: rz + m, cz: 0.004 }));
}

/** Shell radius at a ring height and angle (for placing decals just above the surface). */
export function radiusAt(rings: readonly Ring[], y: number, angleDeg: number): number {
  let lo = rings[0];
  let hi = rings[rings.length - 1];
  for (let i = 0; i + 1 < rings.length; i++) {
    const a = rings[i];
    const b = rings[i + 1];
    if (a !== undefined && b !== undefined && y >= a.y && y <= b.y) {
      lo = a;
      hi = b;
    }
  }
  if (lo === undefined || hi === undefined) return 0.1;
  const t = hi.y === lo.y ? 0 : (y - lo.y) / (hi.y - lo.y);
  const rx = lo.rx + (hi.rx - lo.rx) * t;
  const rz = (lo.rz ?? lo.rx) + ((hi.rz ?? hi.rx) - (lo.rz ?? lo.rx)) * t;
  const a = (angleDeg * Math.PI) / 180;
  return Math.hypot(Math.sin(a) * rx, Math.cos(a) * rz) + (lo.cz ?? 0) * Math.cos(a);
}

/** Flat quad facing outwards at angle around the head, centred at height y, at radius r. */
export function decal(
  mb: MeshBuilder,
  angleDeg: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: Rgb,
): void {
  mb.with(rotY(angleDeg), () => {
    mb.quad(
      [-w / 2, y - h / 2, r],
      [w / 2, y - h / 2, r],
      [w / 2, y + h / 2, r],
      [-w / 2, y + h / 2, r],
      color,
    );
  });
}

/** Hexagonal decal (eye holes, spots). */
export function spot(
  mb: MeshBuilder,
  angleDeg: number,
  y: number,
  rw: number,
  rh: number,
  r: number,
  color: Rgb,
): void {
  mb.with(rotY(angleDeg), () => {
    const pts: V3[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      pts.push([Math.cos(a) * rw, y + Math.sin(a) * rh, r]);
    }
    const c: V3 = [0, y, r];
    for (let i = 0; i < 6; i++) mb.tri(c, pts[i] ?? c, pts[(i + 1) % 6] ?? c, color);
  });
}

/** Decal on a shell: works out the radius itself. */
export function onShell(
  rings: readonly Ring[],
  lift = 0.004,
): (angle: number, y: number) => number {
  return (angle, y) => radiusAt(rings, y, angle) + lift;
}

/** Shell loft with a colour function written in (ring, angle) terms. */
export function shell(
  mb: MeshBuilder,
  rings: readonly Ring[],
  sides: number,
  color: (ring: number, angle: number, side: number) => Rgb,
  opts: { arc?: number; caps?: boolean } = {},
): void {
  const arc = opts.arc ?? 360;
  const start = -arc / 2;
  const fn: ColorFn = (ring, side) => color(ring, sideAngle(side, sides, start, arc), side);
  mb.loft(rings, sides, fn, { arc, caps: opts.caps ?? true, startDeg: start });
}

/** Alternate a colour slightly per ring, for knit or brushed looks. */
export function banded(c: Rgb, ring: number, amount = 0.08): Rgb {
  return shade(c, ring % 2 === 0 ? 1 : 1 - amount);
}
