// The PS2 pass (docs/spec-client.md, Rendering → PS2 pass): one full-screen shader that reads the
// 854×480 world target and draws it to the canvas. Every step works on the low-res pixel grid,
// so the upscale stays nearest-filtered and the dither pattern is one target pixel per cell:
//   linear fog (from the target's depth) → linear→sRGB → alternating-line shimmer →
//   4×4 Bayer dither into 5-6-5 colour.
// The JS functions below mirror the shader's maths so tests can check it without WebGL.
import * as THREE from 'three';
import { RENDER_H, RENDER_W } from './view-math';

/** 4×4 Bayer matrix, row-major, values 0–15. */
export const BAYER4: readonly number[] = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Quantisation steps per channel: 5-6-5 bits. */
export const LEVELS_565 = [31, 63, 31] as const;

/** Shimmer: every other line is this much darker, swapping lines each frame. */
export const SHIMMER = 0.03;

/** Fog colour (sRGB hex) and how much of it the far end reaches. */
export const FOG_COLOR = 0x15232a;
export const FOG_MAX = 0.65;

/** Ordered-dither threshold for a pixel, in (−0.5, 0.5). */
export function bayerThreshold(x: number, y: number): number {
  const i = (((y % 4) + 4) % 4) * 4 + (((x % 4) + 4) % 4);
  return ((BAYER4[i] ?? 0) + 0.5) / 16 - 0.5;
}

/** One sRGB channel (0–1) dithered at pixel (x, y) and quantised to `levels` steps. */
export function quantise(c: number, levels: number, x: number, y: number): number {
  const q = Math.floor(c * levels + 0.5 + bayerThreshold(x, y)) / levels;
  return Math.min(1, Math.max(0, q));
}

/** An sRGB colour (0–1 per channel) after the 5-6-5 dither at pixel (x, y). */
export function quantise565(
  rgb: readonly [number, number, number],
  x: number,
  y: number,
): [number, number, number] {
  return [
    quantise(rgb[0], LEVELS_565[0], x, y),
    quantise(rgb[1], LEVELS_565[1], x, y),
    quantise(rgb[2], LEVELS_565[2], x, y),
  ];
}

/** Brightness factor of target line y on a frame (frame parity swaps which lines dim). */
export function shimmerFactor(y: number, frame: number, amount = SHIMMER): number {
  return (y + frame) % 2 === 1 ? 1 - amount : 1;
}

/** Fog amount (0–FOG_MAX) at a view depth for a fog range. */
export function fogAmount(depth: number, near: number, far: number, max = FOG_MAX): number {
  if (far <= near) return depth >= far ? max : 0;
  return max * Math.min(1, Math.max(0, (depth - near) / (far - near)));
}

/**
 * Fog range for the orthographic iso camera: depth grows by 1/tan(pitch) per unit of screen
 * height on the ground, so the range scales with the zoom. The fog starts a little above the
 * focus and is full at the top edge, leaving the player and the area in front clear.
 */
export function fogRange(
  focusDepth: number,
  halfHeight: number,
  pitchDeg: number,
): { near: number; far: number } {
  const perUnit = 1 / Math.tan(THREE.MathUtils.degToRad(pitchDeg));
  return {
    near: focusDepth + 0.25 * halfHeight * perUnit,
    far: focusDepth + 1.4 * halfHeight * perUnit,
  };
}

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragmentShader = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 resolution;
uniform float cameraNear;
uniform float cameraFar;
uniform float fogNear;
uniform float fogFar;
uniform float fogMax;
uniform vec3 fogColor;
uniform float shimmer;
uniform float frame;
varying vec2 vUv;

const float BAYER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0,
                                  3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);

void main() {
  vec2 px = min(floor(vUv * resolution), resolution - 1.0);
  vec2 uv = (px + 0.5) / resolution;
  vec3 col = texture2D(tColor, uv).rgb;

  // Linear fog: an orthographic depth buffer is linear in view distance.
  float d = texture2D(tDepth, uv).x;
  float viewZ = cameraNear + d * (cameraFar - cameraNear);
  float f = fogMax * clamp((viewZ - fogNear) / max(fogFar - fogNear, 1e-3), 0.0, 1.0);
  col = mix(col, fogColor, f);

  vec3 c = linearToOutputTexel(vec4(col, 1.0)).rgb;
  c *= 1.0 - shimmer * mod(px.y + frame, 2.0);

  // 4×4 ordered dither into 5-6-5.
  int bi = int(mod(px.y, 4.0)) * 4 + int(mod(px.x, 4.0));
  float t = (BAYER[bi] + 0.5) / 16.0 - 0.5;
  vec3 levels = vec3(31.0, 63.0, 31.0);
  c = clamp(floor(c * levels + 0.5 + t) / levels, 0.0, 1.0);
  gl_FragColor = vec4(c, 1.0);
}`;

export type Ps2Pass = {
  readonly material: THREE.ShaderMaterial;
  /** Fog range in view depth (camera units). */
  setFog(near: number, far: number): void;
  /** Advance the shimmer one frame (it stays still when the player prefers reduced motion). */
  nextFrame(): void;
  dispose(): void;
};

export type Ps2Options = {
  color: THREE.Texture;
  depth: THREE.Texture;
  camera: THREE.OrthographicCamera;
  reducedMotion?: boolean;
};

export function createPs2Pass(o: Ps2Options): Ps2Pass {
  const fog = new THREE.Color(FOG_COLOR); // converted to linear by ColorManagement
  const material = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: o.color },
      tDepth: { value: o.depth },
      resolution: { value: new THREE.Vector2(RENDER_W, RENDER_H) },
      cameraNear: { value: o.camera.near },
      cameraFar: { value: o.camera.far },
      fogNear: { value: o.camera.far },
      fogFar: { value: o.camera.far },
      fogMax: { value: FOG_MAX },
      fogColor: { value: new THREE.Vector3(fog.r, fog.g, fog.b) },
      shimmer: { value: SHIMMER },
      frame: { value: 0 },
    },
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  const u = material.uniforms as Record<string, THREE.IUniform<number>>;
  let frame = 0;
  return {
    material,
    setFog(near, far) {
      if (u.fogNear !== undefined) u.fogNear.value = near;
      if (u.fogFar !== undefined) u.fogFar.value = far;
    },
    nextFrame() {
      if (o.reducedMotion === true) return;
      frame ^= 1;
      if (u.frame !== undefined) u.frame.value = frame;
    },
    dispose() {
      material.dispose();
    },
  };
}
