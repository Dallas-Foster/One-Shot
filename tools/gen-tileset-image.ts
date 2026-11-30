// Draws content/tiled/tileset.png: one 32×32 swatch per sim tile code 0–10, left to right, so the
// Tiled editor can show tileset.tsj. Editor-only art; the game never loads it. Re-run after
// changing a colour:
//   node --experimental-strip-types tools/gen-tileset-image.ts
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

export const TILE = 32;

type Rgb = [number, number, number];
type Pattern = 'plain' | 'diagonal' | 'hstripes' | 'cross' | 'bar' | 'box' | 'dots';

/** Index = sim tile code (docs/spec-sim.md). */
export const SWATCHES: readonly { name: string; color: Rgb; pattern: Pattern }[] = [
  { name: 'floor', color: [200, 196, 184], pattern: 'plain' },
  { name: 'wall', color: [58, 60, 70], pattern: 'plain' },
  { name: 'glass', color: [140, 210, 230], pattern: 'diagonal' },
  { name: 'door', color: [150, 100, 55], pattern: 'bar' },
  { name: 'red door', color: [200, 50, 45], pattern: 'bar' },
  { name: 'blue door', color: [45, 90, 210], pattern: 'bar' },
  { name: 'stairs up', color: [80, 170, 90], pattern: 'hstripes' },
  { name: 'stairs down', color: [40, 110, 60], pattern: 'hstripes' },
  { name: 'vault wall', color: [190, 160, 60], pattern: 'cross' },
  // 9 exists only at runtime (a door once opened); the converter rejects it in a map.
  { name: 'open door (runtime only)', color: [90, 90, 90], pattern: 'dots' },
  { name: 'cover', color: [176, 120, 70], pattern: 'box' },
];

function shade(c: Rgb, f: number): Rgb {
  return [Math.round(c[0] * f), Math.round(c[1] * f), Math.round(c[2] * f)];
}

function pixel(pattern: Pattern, color: Rgb, x: number, y: number): Rgb {
  if (x === 0 || y === 0 || x === TILE - 1 || y === TILE - 1) return shade(color, 0.6);
  const mark =
    (pattern === 'diagonal' && (x + y) % 8 === 0) ||
    (pattern === 'hstripes' && y % 6 < 2) ||
    (pattern === 'cross' && (x === y || x + y === TILE - 1)) ||
    (pattern === 'bar' && x > 12 && x < 19) ||
    (pattern === 'box' && (x === 6 || y === 6 || x === TILE - 7 || y === TILE - 7)) ||
    (pattern === 'dots' && x % 6 === 3 && y % 6 === 3);
  return mark ? shade(color, 0.7) : color;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** An RGB PNG of the swatches in one row. */
export function tilesetPng(): Buffer {
  const width = TILE * SWATCHES.length;
  const rows: Buffer[] = [];
  for (let y = 0; y < TILE; y++) {
    const row = Buffer.alloc(1 + width * 3); // filter byte 0 = none
    for (let x = 0; x < width; x++) {
      const s = SWATCHES[Math.floor(x / TILE)];
      if (s === undefined) continue;
      const [r, g, b] = pixel(s.pattern, s.color, x % TILE, y);
      row.writeUInt8(r, 1 + x * 3);
      row.writeUInt8(g, 2 + x * 3);
      row.writeUInt8(b, 3 + x * 3);
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(TILE, 4);
  header.writeUInt8(8, 8); // bit depth
  header.writeUInt8(2, 9); // colour type: RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function main(): void {
  const target = fileURLToPath(new URL('../content/tiled/tileset.png', import.meta.url));
  writeFileSync(target, tilesetPng());
  console.log(`wrote ${target}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
