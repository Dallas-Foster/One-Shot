// Tiny pixel-art textures for effects, built as DataTextures (no canvas, so they also work in tests):
// the "?" and "!" alert icons, a dithered smoke puff, and a soft dot for sparks and decoy blinks.
import * as THREE from 'three';

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** 10×12 icons: '#' fill, 'o' outline. */
export const ICONS: Readonly<Record<'?' | '!', readonly string[]>> = {
  '?': [
    '.oooooo...',
    'o######o..',
    'o##oo##o..',
    '.oo.o##o..',
    '...o##o...',
    '..o##o....',
    '..o##o....',
    '...oo.....',
    '..o##o....',
    '..o##o....',
    '...oo.....',
    '..........',
  ],
  '!': [
    '...oooo...',
    '..o####o..',
    '..o####o..',
    '..o####o..',
    '...o##o...',
    '...o##o...',
    '...o##o...',
    '....oo....',
    '...o##o...',
    '...o##o...',
    '....oo....',
    '..........',
  ],
};

function texture(data: Uint8Array, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** RGBA pixels for an icon; DataTexture rows run bottom-up, so the art is flipped here. */
export function iconPixels(
  art: readonly string[],
  fill: readonly [number, number, number],
): Uint8Array {
  const h = art.length;
  const w = art[0]?.length ?? 0;
  const out = new Uint8Array(w * h * 4);
  art.forEach((row, r) => {
    for (let c = 0; c < w; c++) {
      const ch = row[c];
      const o = ((h - 1 - r) * w + c) * 4;
      if (ch === '#') out.set([fill[0], fill[1], fill[2], 255], o);
      else if (ch === 'o') out.set([20, 14, 10, 255], o);
    }
  });
  return out;
}

export function iconTexture(kind: '?' | '!'): THREE.DataTexture {
  const art = ICONS[kind];
  const fill: [number, number, number] = kind === '!' ? [255, 64, 48] : [255, 196, 60];
  return texture(iconPixels(art, fill), art[0]?.length ?? 0, art.length);
}

/** Round puff whose alpha falls off towards the edge, ordered-dithered to hard pixels. */
export function puffPixels(
  size: number,
  rgb: readonly [number, number, number],
  solid = 0.55,
): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c) / c;
      const a = Math.max(0, Math.min(1, (1 - d) / (1 - solid)));
      const threshold = ((BAYER[(y & 3) * 4 + (x & 3)] ?? 0) + 0.5) / 16;
      const o = (y * size + x) * 4;
      const shade = 1 - d * 0.25;
      out.set([rgb[0] * shade, rgb[1] * shade, rgb[2] * shade, a > threshold ? 255 : 0], o);
    }
  return out;
}

export function puffTexture(
  rgb: readonly [number, number, number] = [196, 200, 204],
  size = 32,
): THREE.DataTexture {
  return texture(puffPixels(size, rgb), size, size);
}

export function dotTexture(rgb: readonly [number, number, number]): THREE.DataTexture {
  return texture(puffPixels(8, rgb, 0.4), 8, 8);
}
