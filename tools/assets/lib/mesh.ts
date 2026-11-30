// Low-poly mesh builder: flat-shaded triangles with vertex colours, optional box-projected UVs and
// one skinning joint per triangle (rigid skinning, PS2 style). Primitives are placed through a
// transform stack. Faces wind counter-clockwise seen from outside.
import { IDENTITY, apply, cross, mul, normalize, sub, type Mat4, type V3 } from './mat';

export type Rgb = readonly [number, number, number]; // sRGB 0–255

/** Per-face colour for lofts: ring is the band index (bottom up), side the column index. */
export type ColorFn = (ring: number, side: number) => Rgb;

export type Ring = { y: number; rx: number; rz?: number; cx?: number; cz?: number };

export class MeshBuilder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly colors: number[] = [];
  readonly uvs: number[] = [];
  readonly joints: number[] = [];
  /** Joint index given to triangles added from now on. */
  joint = 0;
  /** Texture repeats per world unit for box-projected UVs. */
  uvScale = 1;
  private stack: Mat4[] = [IDENTITY];

  get triangles(): number {
    return this.positions.length / 9;
  }

  private get xf(): Mat4 {
    return this.stack[this.stack.length - 1] ?? IDENTITY;
  }

  /** Run fn with m applied on top of the current transform. */
  with(m: Mat4, fn: () => void): void {
    this.push(m);
    try {
      fn();
    } finally {
      this.pop();
    }
  }

  push(m: Mat4): void {
    this.stack.push(mul(this.xf, m));
  }

  pop(): void {
    if (this.stack.length > 1) this.stack.pop();
  }

  /** Triangle in local space (counter-clockwise from outside). */
  tri(a: V3, b: V3, c: V3, color: Rgb): void {
    const pa = apply(this.xf, a);
    const pb = apply(this.xf, b);
    const pc = apply(this.xf, c);
    const n = normalize(cross(sub(pb, pa), sub(pc, pa)));
    const ax = Math.abs(n[0]);
    const ay = Math.abs(n[1]);
    const az = Math.abs(n[2]);
    for (const p of [pa, pb, pc]) {
      this.positions.push(p[0], p[1], p[2]);
      this.normals.push(n[0], n[1], n[2]);
      this.colors.push(color[0], color[1], color[2]);
      const s = this.uvScale;
      if (ay >= ax && ay >= az) this.uvs.push(p[0] * s, p[2] * s);
      else if (ax >= az) this.uvs.push(p[2] * s, 1 - p[1] * s);
      else this.uvs.push(p[0] * s, 1 - p[1] * s);
      this.joints.push(this.joint);
    }
  }

  /** Quad a-b-c-d counter-clockwise from outside. */
  quad(a: V3, b: V3, c: V3, d: V3, color: Rgb): void {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  /** Axis-aligned box between two corners. faces: optional colours for +x −x +y −y +z −z. */
  box(
    min: V3,
    max: V3,
    color: Rgb,
    faces?: Partial<Record<'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz', Rgb | null>>,
  ): void {
    const [x0, y0, z0] = min;
    const [x1, y1, z1] = max;
    const f = (k: 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz'): Rgb | null =>
      faces?.[k] === undefined ? color : faces[k];
    const put = (k: 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz', a: V3, b: V3, c: V3, d: V3): void => {
      const col = f(k);
      if (col !== null) this.quad(a, b, c, d, col);
    };
    put('px', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    put('nx', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    put('py', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    put('ny', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    put('pz', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    put('nz', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
  }

  /** Box from a centre and full size. */
  cube(centre: V3, size: V3, color: Rgb, faces?: Parameters<MeshBuilder['box']>[3]): void {
    const h: V3 = [size[0] / 2, size[1] / 2, size[2] / 2];
    this.box(
      [centre[0] - h[0], centre[1] - h[1], centre[2] - h[2]],
      [centre[0] + h[0], centre[1] + h[1], centre[2] + h[2]],
      color,
      faces,
    );
  }

  /**
   * Stack of elliptical rings along +y joined into a tube; rings with radius 0 make points (cones,
   * domes). Side 0 faces +z. caps closes the bottom and top rings with fans.
   */
  loft(
    rings: readonly Ring[],
    sides: number,
    color: Rgb | ColorFn,
    opts: { caps?: boolean; arc?: number; startDeg?: number } = {},
  ): void {
    const caps = opts.caps ?? true;
    const arc = opts.arc ?? 360;
    const full = arc >= 360;
    const start = ((opts.startDeg ?? -arc / 2) * Math.PI) / 180;
    const cols = full ? sides : sides + 1;
    const colorAt: ColorFn = typeof color === 'function' ? color : () => color;
    const pts = rings.map((r) => {
      const out: V3[] = [];
      for (let i = 0; i < cols; i++) {
        const a = start + (i / sides) * ((arc * Math.PI) / 180);
        out.push([
          (r.cx ?? 0) + Math.sin(a) * r.rx,
          r.y,
          (r.cz ?? 0) + Math.cos(a) * (r.rz ?? r.rx),
        ]);
      }
      return out;
    });
    for (let j = 0; j + 1 < pts.length; j++) {
      const lo = pts[j] ?? [];
      const hi = pts[j + 1] ?? [];
      for (let i = 0; i < sides; i++) {
        const i2 = full ? (i + 1) % sides : i + 1;
        const a = lo[i];
        const b = lo[i2];
        const c = hi[i2];
        const d = hi[i];
        if (a === undefined || b === undefined || c === undefined || d === undefined) continue;
        const col = colorAt(j, i);
        const loPoint = (rings[j]?.rx ?? 0) === 0;
        const hiPoint = (rings[j + 1]?.rx ?? 0) === 0;
        if (loPoint && hiPoint) continue;
        if (loPoint) this.tri(a, c, d, col);
        else if (hiPoint) this.tri(a, b, c, col);
        else this.quad(a, b, c, d, col);
      }
    }
    if (!caps || !full) return;
    const first = rings[0];
    const last = rings[rings.length - 1];
    if (first !== undefined && first.rx > 0) this.fan(pts[0] ?? [], first, true, colorAt(-1, 0));
    if (last !== undefined && last.rx > 0)
      this.fan(pts[pts.length - 1] ?? [], last, false, colorAt(rings.length - 1, 0));
  }

  private fan(ring: V3[], r: Ring, down: boolean, color: Rgb): void {
    const c: V3 = [r.cx ?? 0, r.y, r.cz ?? 0];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (a === undefined || b === undefined) continue;
      if (down) this.tri(c, b, a, color);
      else this.tri(c, a, b, color);
    }
  }

  /** Cylinder along +y. */
  cylinder(r: number, y0: number, y1: number, sides: number, color: Rgb | ColorFn): void {
    this.loft(
      [
        { y: y0, rx: r },
        { y: y1, rx: r },
      ],
      sides,
      color,
    );
  }

  /** Low-poly ellipsoid centred on the origin of the current transform. */
  sphere(
    rx: number,
    ry: number,
    rz: number,
    sides: number,
    bands: number,
    color: Rgb | ColorFn,
  ): void {
    const rings: Ring[] = [];
    for (let j = 0; j <= bands; j++) {
      const t = (j / bands) * Math.PI;
      rings.push({ y: -Math.cos(t) * ry, rx: Math.sin(t) * rx, rz: Math.sin(t) * rz });
    }
    rings[0] = { y: -ry, rx: 0 };
    rings[bands] = { y: ry, rx: 0 };
    this.loft(rings, sides, color, { caps: false });
  }

  /** Convex polygon (x, z pairs, counter-clockwise from +y) extruded from y0 to y1. */
  extrude(
    poly: readonly (readonly [number, number])[],
    y0: number,
    y1: number,
    color: Rgb,
    sideColor?: Rgb,
  ): void {
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % n];
      if (p === undefined || q === undefined) continue;
      this.quad(
        [q[0], y0, q[1]],
        [p[0], y0, p[1]],
        [p[0], y1, p[1]],
        [q[0], y1, q[1]],
        sideColor ?? color,
      );
    }
    for (let i = 1; i + 1 < n; i++) {
      const a = poly[0];
      const b = poly[i];
      const c = poly[i + 1];
      if (a === undefined || b === undefined || c === undefined) continue;
      this.tri([a[0], y1, a[1]], [c[0], y1, c[1]], [b[0], y1, b[1]], color);
      this.tri([a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y0, c[1]], color);
    }
  }
}

/** Multiply an sRGB colour by f (clamped). */
export function shade(c: Rgb, f: number): Rgb {
  const k = (v: number): number => Math.max(0, Math.min(255, Math.round(v * f)));
  return [k(c[0]), k(c[1]), k(c[2])];
}

/** Mix two colours, t = 0 gives a. */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

export function hex(h: number): Rgb {
  return [(h >> 16) & 255, (h >> 8) & 255, h & 255];
}
