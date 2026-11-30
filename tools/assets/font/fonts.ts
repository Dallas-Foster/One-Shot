// The two UI fonts: "One Job Display" (chunky slanted capitals for titles, money and the HUD's big
// numbers) and "One Job Body" (5×7 pixel sans for everything else). One pixel = 128 font units,
// 8 pixels to the em, so they are crisp at 8, 16, 24 and 32 px.
import { GLYPHS, bitmap, displayBitmap, type Bitmap } from './glyphs';
import { buildTtf, type FontInfo, type GlyphDef, type Rect } from './ttf';

export const PX = 128;
const BASE_ROW = 6; // bottom row sitting on the baseline

/** Merge a bitmap's ink into rectangles: runs per row, then identical runs stacked vertically. */
export function bitmapRects(b: Bitmap, left = 0): Rect[] {
  const open = new Map<string, Rect>();
  const done: Rect[] = [];
  b.rows.forEach((row, r) => {
    const runs: [number, number][] = [];
    let start = -1;
    for (let c = 0; c <= row.length; c++) {
      const on = row[c] === true;
      if (on && start < 0) start = c;
      if (!on && start >= 0) {
        runs.push([start, c]);
        start = -1;
      }
    }
    const y0 = (BASE_ROW - r) * PX;
    const next = new Map<string, Rect>();
    for (const [c0, c1] of runs) {
      const key = `${c0}:${c1}`;
      const prev = open.get(key);
      if (prev !== undefined) {
        prev[1] = y0; // extend down
        next.set(key, prev);
        open.delete(key);
      } else {
        next.set(key, [(c0 + left) * PX, y0, (c1 + left) * PX, y0 + PX]);
      }
    }
    for (const rect of open.values()) done.push(rect);
    open.clear();
    for (const [k, v] of next) open.set(k, v);
  });
  for (const rect of open.values()) done.push(rect);
  return done.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
}

function notdef(): GlyphDef {
  const w = 5 * PX;
  const h = 7 * PX;
  const t = PX;
  return {
    codepoint: null,
    advance: w + PX,
    rects: [
      [0, 0, w, t],
      [0, h - t, w, h],
      [0, t, t, h - t],
      [w - t, t, w, h - t],
    ],
  };
}

function metrics(family: string, style: string, bold: boolean, italicAngle: number): FontInfo {
  return {
    family,
    style,
    version: '1.000',
    copyright: 'Original pixel font made for ONE JOB.',
    unitsPerEm: 8 * PX,
    ascender: 8 * PX,
    descender: -2 * PX,
    capHeight: 7 * PX,
    xHeight: 5 * PX,
    weight: bold ? 700 : 400,
    bold,
    italicAngle,
  };
}

const chars = (): string[] =>
  Object.keys(GLYPHS).sort((a, b) => (a.codePointAt(0) ?? 0) - (b.codePointAt(0) ?? 0));

export function bodyFont(): Uint8Array {
  const glyphs: GlyphDef[] = [notdef()];
  for (const ch of chars()) {
    const src = GLYPHS[ch];
    if (src === undefined) continue;
    const b = bitmap(src);
    const space = ch === ' ' || ch === '\u00a0';
    glyphs.push({
      codepoint: ch.codePointAt(0) ?? 0,
      advance: (b.width + 1) * PX,
      rects: space ? [] : bitmapRects(b),
    });
  }
  return buildTtf(metrics('One Job Body', 'Regular', false, 0), glyphs);
}

export function displayFont(): Uint8Array {
  const glyphs: GlyphDef[] = [notdef()];
  for (const ch of chars()) {
    const b = displayBitmap(ch);
    if (b === null) continue;
    const space = ch === ' ' || ch === '\u00a0';
    glyphs.push({
      codepoint: ch.codePointAt(0) ?? 0,
      advance: b.advance * PX,
      rects: space ? [] : bitmapRects(b),
    });
  }
  return buildTtf(metrics('One Job Display', 'Bold', true, -16), glyphs);
}
