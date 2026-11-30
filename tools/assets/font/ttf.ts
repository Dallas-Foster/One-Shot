// Minimal TrueType (.ttf) writer for pixel fonts: every glyph is a set of axis-aligned rectangles.
// Writes the ten tables browsers' font sanitisers require (OS/2, cmap, glyf, head, hhea, hmtx,
// loca, maxp, name, post) with correct checksums. No hinting, kerning or composite glyphs.

import { Writer, checksum } from './ttf-writer';

export type Rect = [number, number, number, number]; // x0, y0, x1, y1 in font units, y up
export type GlyphDef = { codepoint: number | null; advance: number; rects: Rect[] }; // null = .notdef

export type FontInfo = {
  family: string;
  style: string; // 'Regular', 'Bold' …
  version: string; // '1.000'
  copyright: string;
  unitsPerEm: number;
  ascender: number;
  descender: number; // negative
  capHeight: number;
  xHeight: number;
  weight: number; // usWeightClass
  bold: boolean;
  italicAngle: number; // degrees, negative leans right
};

function bbox(rects: readonly Rect[]): [number, number, number, number] {
  if (rects.length === 0) return [0, 0, 0, 0];
  return [
    Math.min(...rects.map((r) => r[0])),
    Math.min(...rects.map((r) => r[1])),
    Math.max(...rects.map((r) => r[2])),
    Math.max(...rects.map((r) => r[3])),
  ];
}

/** One simple glyph: each rectangle is a clockwise four-point contour. */
function glyphData(rects: readonly Rect[]): Uint8Array {
  if (rects.length === 0) return new Uint8Array(0);
  const w = new Writer();
  const [x0, y0, x1, y1] = bbox(rects);
  w.i16(rects.length).i16(x0).i16(y0).i16(x1).i16(y1);
  rects.forEach((_, i) => w.u16(i * 4 + 3)); // endPtsOfContours
  w.u16(0); // no instructions
  for (let i = 0; i < rects.length * 4; i++) w.u8(0x01); // on-curve, 16-bit deltas
  const pts = rects.flatMap((r): [number, number][] => [
    [r[0], r[1]],
    [r[0], r[3]],
    [r[2], r[3]],
    [r[2], r[1]],
  ]);
  let px = 0;
  for (const [x] of pts) {
    w.i16(x - px);
    px = x;
  }
  let py = 0;
  for (const [, y] of pts) {
    w.i16(y - py);
    py = y;
  }
  return w.pad4().done();
}

function nameTable(info: FontInfo): Uint8Array {
  const ps = `${info.family}-${info.style}`.replace(/[^A-Za-z0-9-]/g, '');
  const strings: [number, string][] = [
    [0, info.copyright],
    [1, info.family],
    [2, info.style],
    [3, `${info.version};${ps}`],
    [4, `${info.family} ${info.style}`],
    [5, `Version ${info.version}`],
    [6, ps],
  ];
  const encoded = strings.map(([id, s]) => {
    const w = new Writer();
    for (const ch of s) w.u16(ch.charCodeAt(0));
    return { id, data: w.done() };
  });
  const w = new Writer();
  w.u16(0)
    .u16(encoded.length)
    .u16(6 + encoded.length * 12);
  let offset = 0;
  for (const e of encoded) {
    w.u16(3).u16(1).u16(0x409).u16(e.id).u16(e.data.length).u16(offset);
    offset += e.data.length;
  }
  for (const e of encoded) w.raw(e.data);
  return w.done();
}

function cmapTable(glyphs: readonly GlyphDef[]): Uint8Array {
  // Segments of consecutive codepoints with consecutive glyph ids.
  const pairs = glyphs.flatMap((g, gid) =>
    g.codepoint === null ? [] : [[g.codepoint, gid] as const],
  );
  pairs.sort((a, b) => a[0] - b[0]);
  const segs: { start: number; end: number; delta: number }[] = [];
  for (const [cp, gid] of pairs) {
    const last = segs[segs.length - 1];
    if (last !== undefined && cp === last.end + 1 && gid - cp === last.delta) last.end = cp;
    else segs.push({ start: cp, end: cp, delta: gid - cp });
  }
  segs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const n = segs.length;
  const pow = 2 ** Math.floor(Math.log2(n));
  const sub = new Writer();
  sub
    .u16(4)
    .u16(16 + n * 8)
    .u16(0)
    .u16(n * 2)
    .u16(pow * 2)
    .u16(Math.log2(pow))
    .u16(n * 2 - pow * 2);
  for (const s of segs) sub.u16(s.end);
  sub.u16(0);
  for (const s of segs) sub.u16(s.start);
  for (const s of segs) sub.u16((s.delta + 65536) % 65536);
  for (let i = 0; i < n; i++) sub.u16(0);
  const body = sub.done();
  const w = new Writer();
  w.u16(0).u16(2);
  w.u16(0).u16(3).u32(20); // Unicode BMP
  w.u16(3).u16(1).u32(20); // Windows Unicode BMP
  return w.raw(body).done();
}

export function buildTtf(info: FontInfo, glyphs: readonly GlyphDef[]): Uint8Array {
  const glyf = new Writer();
  const offsets: number[] = [];
  for (const g of glyphs) {
    offsets.push(glyf.length);
    glyf.raw(glyphData(g.rects));
  }
  offsets.push(glyf.length);
  const boxes = glyphs.map((g) => bbox(g.rects));
  const inked = boxes.filter((_, i) => (glyphs[i]?.rects.length ?? 0) > 0);
  const xMin = Math.min(...inked.map((b) => b[0]));
  const yMin = Math.min(...inked.map((b) => b[1]));
  const xMax = Math.max(...inked.map((b) => b[2]));
  const yMax = Math.max(...inked.map((b) => b[3]));
  const maxAdvance = Math.max(...glyphs.map((g) => g.advance));
  const maxPoints = Math.max(...glyphs.map((g) => g.rects.length * 4));
  const maxContours = Math.max(...glyphs.map((g) => g.rects.length));
  const cps = glyphs.flatMap((g) => (g.codepoint === null ? [] : [g.codepoint]));
  const avg = Math.round(glyphs.reduce((s, g) => s + g.advance, 0) / glyphs.length);

  const head = new Writer()
    .fixed(1)
    .fixed(1)
    .u32(0)
    .u32(0x5f0f3cf5)
    .u16(0x000b)
    .u16(info.unitsPerEm)
    .u32(0)
    .u32(3_850_000_000)
    .u32(0)
    .u32(3_850_000_000) // created / modified (fixed for reproducible files)
    .i16(xMin)
    .i16(yMin)
    .i16(xMax)
    .i16(yMax)
    .u16(info.bold ? 1 : 0)
    .u16(8)
    .i16(2)
    .i16(1)
    .i16(0)
    .done();
  const hhea = new Writer()
    .fixed(1)
    .i16(info.ascender)
    .i16(info.descender)
    .i16(0)
    .u16(maxAdvance)
    .i16(Math.min(0, ...boxes.map((b, i) => ((glyphs[i]?.rects.length ?? 0) > 0 ? b[0] : 0))))
    .i16(Math.min(...glyphs.map((g, i) => g.advance - (boxes[i]?.[2] ?? 0))))
    .i16(xMax)
    .i16(1)
    .i16(0)
    .i16(0)
    .i16(0)
    .i16(0)
    .i16(0)
    .i16(0)
    .i16(0)
    .u16(glyphs.length)
    .done();
  const maxp = new Writer()
    .fixed(1)
    .u16(glyphs.length)
    .u16(maxPoints)
    .u16(maxContours)
    .u16(0)
    .u16(0)
    .u16(2)
    .u16(0)
    .u16(0)
    .u16(0)
    .u16(0)
    .u16(0)
    .u16(0)
    .u16(0)
    .u16(0)
    .done();
  const os2 = new Writer()
    .u16(4)
    .i16(avg)
    .u16(info.weight)
    .u16(5)
    .u16(0)
    .i16(info.unitsPerEm / 2)
    .i16(info.unitsPerEm / 2)
    .i16(0)
    .i16(info.unitsPerEm / 8) // subscript
    .i16(info.unitsPerEm / 2)
    .i16(info.unitsPerEm / 2)
    .i16(0)
    .i16(info.unitsPerEm / 2) // superscript
    .i16(info.unitsPerEm / 8)
    .i16(info.xHeight / 2) // strikeout
    .i16(0)
    .raw(new Array<number>(10).fill(0)) // family class, panose
    .u32(0x80000003)
    .u32(1 << 5)
    .u32(0)
    .u32(0) // unicode ranges: Latin, Latin-1, punctuation, arrows
    .tag('OJOB')
    .u16((info.bold ? 0x20 : 0x40) | 0x80) // bold/regular + USE_TYPO_METRICS
    .u16(Math.min(...cps))
    .u16(Math.min(0xffff, Math.max(...cps)))
    .i16(info.ascender)
    .i16(info.descender)
    .i16(0)
    .u16(info.ascender)
    .u16(-info.descender)
    .u32(1)
    .u32(0) // code pages: Latin 1
    .i16(info.xHeight)
    .i16(info.capHeight)
    .u16(0)
    .u16(32)
    .u16(0)
    .done();
  const hmtx = new Writer();
  glyphs.forEach((g, i) => hmtx.u16(g.advance).i16((g.rects.length > 0 ? boxes[i]?.[0] : 0) ?? 0));
  const loca = new Writer();
  for (const o of offsets) loca.u32(o);
  const post = new Writer()
    .fixed(3)
    .fixed(info.italicAngle)
    .i16(-info.unitsPerEm / 8)
    .i16(info.unitsPerEm / 16)
    .u32(0)
    .u32(0)
    .u32(0)
    .u32(0)
    .u32(0)
    .done();

  const tables: [string, Uint8Array][] = [
    ['OS/2', os2],
    ['cmap', cmapTable(glyphs)],
    ['glyf', glyf.done()],
    ['head', head],
    ['hhea', hhea],
    ['hmtx', hmtx.done()],
    ['loca', loca.done()],
    ['maxp', maxp],
    ['name', nameTable(info)],
    ['post', post],
  ];
  const n = tables.length;
  const pow = 2 ** Math.floor(Math.log2(n));
  const out = new Writer();
  out
    .u32(0x00010000)
    .u16(n)
    .u16(pow * 16)
    .u16(Math.log2(pow))
    .u16(n * 16 - pow * 16);
  let offset = 12 + n * 16;
  const padded = tables.map(([t, data]) => {
    const p = new Uint8Array(Math.ceil(data.length / 4) * 4);
    p.set(data);
    return { t, data, p };
  });
  for (const { t, data, p } of padded) {
    out.tag(t).u32(checksum(p)).u32(offset).u32(data.length);
    offset += p.length;
  }
  for (const { p } of padded) out.raw(p);
  const font = out.done();
  // head.checkSumAdjustment makes the whole file sum to 0xB1B0AFBA.
  const headOffset = 12 + n * 16 + padded.slice(0, 3).reduce((s, x) => s + x.p.length, 0);
  const adj = (0xb1b0afba - checksum(font)) >>> 0;
  new DataView(font.buffer).setUint32(headOffset + 8, adj);
  return font;
}
