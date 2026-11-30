// Minimal PNG encoder (8-bit RGB or RGBA, no filtering) for generated textures and brand art.
import { crc32, deflateSync } from 'node:zlib';

export type Image = { width: number; height: number; channels: 3 | 4; data: Uint8Array };

export function createImage(width: number, height: number, channels: 3 | 4 = 3): Image {
  return { width, height, channels, data: new Uint8Array(width * height * channels) };
}

export function setPixel(img: Image, x: number, y: number, rgba: readonly number[]): void {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const o = (y * img.width + x) * img.channels;
  for (let c = 0; c < img.channels; c++) img.data[o + c] = rgba[c] ?? 255;
}

export function getPixel(img: Image, x: number, y: number): number[] {
  const o = (y * img.width + x) * img.channels;
  return Array.from(img.data.subarray(o, o + img.channels));
}

/** Fill a rectangle (clipped to the image). */
export function fillRect(
  img: Image,
  x: number,
  y: number,
  w: number,
  h: number,
  rgba: readonly number[],
): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) setPixel(img, i, j, rgba);
}

function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

export function encodePng(img: Image): Buffer {
  const stride = img.width * img.channels;
  const raw = Buffer.alloc((stride + 1) * img.height);
  for (let y = 0; y < img.height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    raw.set(img.data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(img.width, 0);
  header.writeUInt32BE(img.height, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(img.channels === 4 ? 6 : 2, 9);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

/** 4×4 Bayer matrix, values 0–15. */
export const BAYER4: readonly number[] = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Ordered-dither a 0–255 channel value down to `levels` steps. */
export function ditherChannel(v: number, x: number, y: number, levels: number): number {
  const step = 255 / (levels - 1);
  const t = ((BAYER4[(y & 3) * 4 + (x & 3)] ?? 0) + 0.5) / 16 - 0.5;
  const q = Math.round(v / step + t);
  return Math.max(0, Math.min(255, Math.round(Math.max(0, Math.min(levels - 1, q)) * step)));
}
