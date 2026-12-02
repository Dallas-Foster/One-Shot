// Generated textures, fonts, audio and brand art.
import { describe, expect, it } from 'vitest';
import { SR } from '../assets/audio/dsp';
import { renderSong } from '../assets/audio/music';
import { SFX, finishSfx, loopify } from '../assets/audio/sfx';
import { SONGS } from '../assets/audio/songs';
import { encodeWav, wavSeconds } from '../assets/audio/wav';
import { logoSvg, shareCardPng } from '../assets/brand';
import {
  FAVICON_COLORS,
  FAVICON_ROWS,
  faviconPng,
  faviconSvg,
  profilePicturePng,
} from '../assets/favicon';
import { bitmapRects, bodyFont, displayFont, PX } from '../assets/font/fonts';
import { GLYPHS, bitmap } from '../assets/font/glyphs';
import { TEXTURES } from '../assets/textures';
import { textureNames } from '../assets/models/kit-common';

describe('textures', () => {
  it('covers wall, floor, metal, marble and glass at 64–128 px, plus every kit material', () => {
    for (const name of ['wall', 'floor', 'metal', 'marble', 'glass', ...textureNames()]) {
      const make = TEXTURES[name];
      expect(make, name).toBeDefined();
      const img = make?.();
      expect(img?.width).toBeGreaterThanOrEqual(64);
      expect(img?.width).toBeLessThanOrEqual(128);
      expect(img?.height).toBe(img?.width);
    }
  });
});

/** Tiny TTF reader: table directory, whole-file checksum and the format 4 cmap lookup. */
function readTtf(font: Uint8Array): {
  tables: Map<string, { offset: number; length: number }>;
  sum: number;
  glyphOf: (cp: number) => number;
} {
  const dv = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const n = dv.getUint16(4);
  const tables = new Map<string, { offset: number; length: number }>();
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    const tag = String.fromCharCode(...font.subarray(o, o + 4));
    tables.set(tag, { offset: dv.getUint32(o + 8), length: dv.getUint32(o + 12) });
  }
  let sum = 0;
  for (let i = 0; i < font.length; i += 4) sum = (sum + dv.getUint32(i)) >>> 0;
  const cmap = tables.get('cmap')?.offset ?? 0;
  const sub = cmap + dv.getUint32(cmap + 8);
  const segs = dv.getUint16(sub + 6) / 2;
  const glyphOf = (cp: number): number => {
    for (let s = 0; s < segs; s++) {
      const end = dv.getUint16(sub + 14 + s * 2);
      const start = dv.getUint16(sub + 16 + segs * 2 + s * 2);
      const delta = dv.getUint16(sub + 16 + segs * 4 + s * 2);
      if (cp >= start && cp <= end) return (cp + delta) % 65536;
    }
    return 0;
  };
  return { tables, sum, glyphOf };
}

describe('fonts', () => {
  for (const [name, make] of [
    ['body', bodyFont],
    ['display', displayFont],
  ] as const) {
    it(`${name}: has the required tables, a valid checksum and maps all of printable ASCII`, () => {
      const font = make();
      expect(font.length % 4).toBe(0);
      const ttf = readTtf(font);
      expect([...ttf.tables.keys()]).toEqual([
        'OS/2',
        'cmap',
        'glyf',
        'head',
        'hhea',
        'hmtx',
        'loca',
        'maxp',
        'name',
        'post',
      ]);
      expect(ttf.sum).toBe(0xb1b0afba);
      const ids = new Set<number>();
      for (let cp = 32; cp < 127; cp++) {
        const g = ttf.glyphOf(cp);
        expect(g, String.fromCharCode(cp)).toBeGreaterThan(0);
        ids.add(g);
      }
      expect(ids.size).toBe(95);
      expect(ttf.glyphOf(0x00b7)).toBeGreaterThan(0); // the HUD's middle dot
    });
  }

  it('merges glyph pixels into non-overlapping rectangles covering exactly the ink', () => {
    for (const ch of ['A', 'g', '%', '@']) {
      const b = bitmap(GLYPHS[ch] ?? []);
      const ink = b.rows.flat().filter(Boolean).length;
      const area = bitmapRects(b).reduce(
        (s, r) => s + ((r[2] - r[0]) / PX) * ((r[3] - r[1]) / PX),
        0,
      );
      expect(area, ch).toBe(ink);
    }
  });
});

describe('audio', () => {
  it('encodes mono 16-bit WAV', () => {
    const wav = encodeWav(new Float32Array(SR));
    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe('RIFF');
    expect(wavSeconds(wav)).toBe(1);
  });

  it('renders three eight-bar loops at their tempo, with no clipping or NaN', () => {
    expect(SONGS.map((s) => s.name)).toEqual(['menu', 'infiltrate', 'getaway']);
    for (const song of SONGS) {
      const b = renderSong(song);
      const bars = b.length / SR / ((60 / song.bpm) * 4);
      expect(bars).toBeCloseTo(8, 2);
      let peak = 0;
      for (const v of b) {
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak).toBeLessThanOrEqual(0.9);
      expect(peak).toBeGreaterThan(0.5);
    }
  }, 60_000);

  it('has about 30 sound effects covering the spec list', () => {
    const names = Object.keys(SFX);
    expect(names.length).toBeGreaterThanOrEqual(30);
    for (const n of [
      'footstep-walk-1',
      'door-open',
      'dial-click',
      'drill-loop',
      'alarm-stinger',
      'siren-loop',
      'emp-pulse',
      'smoke-hiss',
      'decoy-throw',
    ]) {
      expect(names).toContain(n);
    }
    for (const [name, make] of Object.entries(SFX)) {
      const b = finishSfx(name, make());
      expect(b.length, name).toBeGreaterThan(SR * 0.02);
      expect(b.every(Number.isFinite), name).toBe(true);
    }
  });

  it('loopify crossfades the tail into the head', () => {
    const b = Float32Array.from({ length: 1000 }, (_, i) => i);
    const out = loopify(b, 100 / SR);
    expect(out.length).toBe(900);
    expect(out[0]).toBe(900); // starts where the old end left off
    expect(out[899]).toBe(899);
  });
});

describe('brand', () => {
  it('draws the tab icon as a 16×16 balaclava, as SVG and a 32×32 PNG', () => {
    expect(FAVICON_ROWS).toHaveLength(16);
    for (const r of FAVICON_ROWS) {
      expect(r).toHaveLength(16);
      for (const ch of r) expect(ch === '.' || ch in FAVICON_COLORS, ch).toBe(true);
      const shape = r.replaceAll('h', 'k'); // the knit highlight is lit from one side
      expect(shape, 'left-right symmetric').toBe([...shape].reverse().join(''));
    }
    const svg = faviconSvg();
    expect(svg).toContain('viewBox="0 0 16 16"');
    expect(svg).toContain('shape-rendering="crispEdges"');
    const png = faviconPng();
    expect(png.readUInt32BE(16)).toBe(32); // IHDR width
    expect(png.readUInt32BE(20)).toBe(32); // IHDR height
  });

  it('draws a 1080×1080 profile picture for Instagram and TikTok', () => {
    const png = profilePicturePng();
    expect(png.readUInt32BE(16)).toBe(1080);
    expect(png.readUInt32BE(20)).toBe(1080);
  });

  it('draws the logo as crisp SVG rectangles and a 1200×630 share card', () => {
    const svg = logoSvg();
    expect(svg).toContain('<svg');
    expect(svg).toContain('shape-rendering="crispEdges"');
    const png = shareCardPng();
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });
});
