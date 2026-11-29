// Pure camera and screen maths for the renderer: letterboxing, the isometric camera offset,
// smoothing, and turning a mouse position into a ground point. No DOM, no WebGL.
import * as THREE from 'three';

/** Internal render resolution (docs/spec-client.md, Rendering). */
export const RENDER_W = 854;
export const RENDER_H = 480;
export const RENDER_ASPECT = RENDER_W / RENDER_H;

/** Largest canvas size with the render aspect that fits the window (letterboxed). */
export function fitLetterbox(winW: number, winH: number): { width: number; height: number } {
  const w = Math.max(1, Math.floor(winW));
  const h = Math.max(1, Math.floor(winH));
  if (w / h > RENDER_ASPECT)
    return { width: Math.max(1, Math.round(h * RENDER_ASPECT)), height: h };
  return { width: w, height: Math.max(1, Math.round(w / RENDER_ASPECT)) };
}

/**
 * Camera position relative to the point it looks at. Yaw 0 looks north (−z); yaw 45 puts the
 * camera south-east of the target (+x, +z), so screen up is sim north-west.
 */
export function cameraOffset(yawDeg: number, pitchDeg: number, distance: number): THREE.Vector3 {
  const yaw = THREE.MathUtils.degToRad(yawDeg);
  const pitch = THREE.MathUtils.degToRad(pitchDeg);
  const flat = Math.cos(pitch) * distance;
  return new THREE.Vector3(Math.sin(yaw) * flat, Math.sin(pitch) * distance, Math.cos(yaw) * flat);
}

/** Frame-rate independent smoothing factor for moving `rate` of the way per second. */
export function followAlpha(dtMs: number, rate: number): number {
  return 1 - Math.exp((-rate * Math.max(0, dtMs)) / 1000);
}

/** Client (CSS pixel) coordinates to normalised device coordinates over an element's rect. */
export function clientToNdc(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } {
  return {
    x: ((clientX - rect.left) / rect.width) * 2 - 1,
    y: -(((clientY - rect.top) / rect.height) * 2 - 1),
  };
}

const raycaster = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();
const ndcVec = new THREE.Vector2();

/** Where a ray from the camera through an NDC point meets the horizontal plane y = planeY. */
export function pickGround(
  camera: THREE.Camera,
  ndc: { x: number; y: number },
  planeY: number,
): { x: number; z: number } | null {
  camera.updateMatrixWorld();
  raycaster.setFromCamera(ndcVec.set(ndc.x, ndc.y), camera);
  plane.constant = -planeY;
  const p = raycaster.ray.intersectPlane(plane, hit);
  return p === null ? null : { x: p.x, z: p.z };
}
