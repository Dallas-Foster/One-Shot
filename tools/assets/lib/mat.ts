// Tiny column-major 4×4 matrix and quaternion helpers for the model generators.

export type V3 = [number, number, number];
export type Mat4 = number[]; // 16 numbers, column-major like glTF
export type Quat = [number, number, number, number]; // x, y, z, w

export const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function mul(a: Mat4, b: Mat4): Mat4 {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += (a[k * 4 + r] ?? 0) * (b[c * 4 + k] ?? 0);
      o[c * 4 + r] = s;
    }
  return o;
}

export function translate(x: number, y: number, z: number): Mat4 {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}

export function scale(x: number, y: number, z: number): Mat4 {
  return [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
}

const RAD = Math.PI / 180;

export function rotX(deg: number): Mat4 {
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}

export function rotY(deg: number): Mat4 {
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}

export function rotZ(deg: number): Mat4 {
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

/** Compose left to right: chain(a, b, c) applies c first, then b, then a. */
export function chain(...ms: Mat4[]): Mat4 {
  return ms.reduce((acc, m) => mul(acc, m), IDENTITY);
}

export function apply(m: Mat4, p: V3): V3 {
  const [x, y, z] = p;
  return [
    (m[0] ?? 0) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0),
    (m[1] ?? 0) * x + (m[5] ?? 0) * y + (m[9] ?? 0) * z + (m[13] ?? 0),
    (m[2] ?? 0) * x + (m[6] ?? 0) * y + (m[10] ?? 0) * z + (m[14] ?? 0),
  ];
}

export function sub(a: V3, b: V3): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function normalize(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l === 0 ? [0, 1, 0] : [v[0] / l, v[1] / l, v[2] / l];
}

/** Quaternion for Euler angles in degrees, applied X then Y then Z (three.js 'XYZ' order). */
export function quatFromEuler(xDeg: number, yDeg: number, zDeg: number): Quat {
  const [c1, s1] = [Math.cos((xDeg * RAD) / 2), Math.sin((xDeg * RAD) / 2)];
  const [c2, s2] = [Math.cos((yDeg * RAD) / 2), Math.sin((yDeg * RAD) / 2)];
  const [c3, s3] = [Math.cos((zDeg * RAD) / 2), Math.sin((zDeg * RAD) / 2)];
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}
