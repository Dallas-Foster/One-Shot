// The PS2 pass maths (render/ps2.ts) without WebGL: Bayer thresholds, 5-6-5 dither, shimmer,
// fog, and the material's uniforms and shader table.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BAYER4,
  FOG_MAX,
  LEVELS_565,
  SHIMMER,
  bayerThreshold,
  createPs2Pass,
  fogAmount,
  fogRange,
  quantise,
  quantise565,
  shimmerFactor,
} from '../src/render/ps2';
import { RENDER_H, RENDER_W } from '../src/render/view-math';

const camera = (): THREE.OrthographicCamera => new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);

function pass(reducedMotion = false): ReturnType<typeof createPs2Pass> {
  return createPs2Pass({
    color: new THREE.Texture(),
    depth: new THREE.DepthTexture(RENDER_W, RENDER_H),
    camera: camera(),
    reducedMotion,
  });
}

describe('Bayer dither', () => {
  it('uses each of the 16 thresholds once per 4×4 cell, centred on zero', () => {
    expect([...BAYER4].sort((a, b) => a - b)).toEqual([...Array(16).keys()]);
    const t: number[] = [];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) t.push(bayerThreshold(x, y));
    expect(new Set(t).size).toBe(16);
    expect(t.reduce((a, b) => a + b, 0)).toBeCloseTo(0, 10);
    expect(Math.min(...t)).toBeGreaterThan(-0.5);
    expect(Math.max(...t)).toBeLessThan(0.5);
  });

  it('repeats every 4 pixels, including negative coordinates', () => {
    expect(bayerThreshold(5, 6)).toBe(bayerThreshold(1, 2));
    expect(bayerThreshold(-1, -1)).toBe(bayerThreshold(3, 3));
  });
});

describe('5-6-5 quantisation', () => {
  it('leaves colours that 5-6-5 can hold exactly unchanged at every pixel', () => {
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        expect(quantise565([0, 0, 0], x, y)).toEqual([0, 0, 0]);
        expect(quantise565([1, 1, 1], x, y)).toEqual([1, 1, 1]);
        expect(quantise565([7 / 31, 40 / 63, 30 / 31], x, y)).toEqual([7 / 31, 40 / 63, 30 / 31]);
      }
  });

  it('only ever outputs 5-6-5 steps, one step either side of the input', () => {
    const c = 0.3;
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        const [r, g, b] = quantise565([c, c, c], x, y);
        for (const [v, L] of [
          [r, LEVELS_565[0]],
          [g, LEVELS_565[1]],
          [b, LEVELS_565[2]],
        ] as const) {
          expect(Number.isInteger(Math.round(v * L * 1e6) / 1e6)).toBe(true);
          expect(Math.abs(v - c)).toBeLessThanOrEqual(1 / L);
        }
      }
  });

  it('averages back to the input over a 4×4 cell (ordered dither keeps the tone)', () => {
    for (const c of [0.1, 0.33, 0.5, 0.77]) {
      let sum = 0;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) sum += quantise(c, 31, x, y);
      expect(Math.abs(sum / 16 - c)).toBeLessThan(1 / 31 / 16 + 1e-9);
    }
  });
});

describe('shimmer', () => {
  it('dims every other line and swaps lines each frame', () => {
    expect(shimmerFactor(0, 0)).toBe(1);
    expect(shimmerFactor(1, 0)).toBe(1 - SHIMMER);
    expect(shimmerFactor(0, 1)).toBe(1 - SHIMMER);
    expect(shimmerFactor(1, 1)).toBe(1);
    expect(SHIMMER).toBeLessThanOrEqual(0.05); // faint
  });
});

describe('fog', () => {
  it('is linear between near and far and capped at FOG_MAX', () => {
    expect(fogAmount(10, 20, 40)).toBe(0);
    expect(fogAmount(30, 20, 40)).toBeCloseTo(FOG_MAX / 2);
    expect(fogAmount(99, 20, 40)).toBe(FOG_MAX);
    expect(fogAmount(5, 5, 5)).toBe(FOG_MAX);
  });

  it('starts beyond the focus and stretches with the zoom', () => {
    const near = fogRange(60, 5, 35);
    const far = fogRange(60, 10, 35);
    expect(near.near).toBeGreaterThan(60);
    expect(near.far).toBeGreaterThan(near.near);
    expect(far.far - far.near).toBeCloseTo(2 * (near.far - near.near));
  });
});

describe('createPs2Pass', () => {
  it('samples the 854×480 target and its depth, with the camera range', () => {
    const p = pass();
    const u = p.material.uniforms;
    expect((u.resolution?.value as THREE.Vector2).toArray()).toEqual([RENDER_W, RENDER_H]);
    expect(u.cameraNear?.value).toBe(0.1);
    expect(u.cameraFar?.value).toBe(200);
    expect(u.tDepth?.value).toBeInstanceOf(THREE.DepthTexture);
    p.setFog(61, 80);
    expect([u.fogNear?.value, u.fogFar?.value]).toEqual([61, 80]);
    p.dispose();
  });

  it('carries the same Bayer table and 5-6-5 levels as the JS mirror', () => {
    const src = pass().material.fragmentShader;
    const table = /float\[16\]\(([^)]*)\)/.exec(src)?.[1] ?? '';
    expect(table.split(',').map((s) => Number(s.trim()))).toEqual([...BAYER4]);
    expect(src).toContain('vec3(31.0, 63.0, 31.0)');
    expect(src).toContain('linearToOutputTexel');
  });

  it('flips the shimmer frame, unless the player prefers reduced motion', () => {
    const p = pass();
    p.nextFrame();
    expect(p.material.uniforms.frame?.value).toBe(1);
    p.nextFrame();
    expect(p.material.uniforms.frame?.value).toBe(0);
    const still = pass(true);
    still.nextFrame();
    expect(still.material.uniforms.frame?.value).toBe(0);
  });
});
