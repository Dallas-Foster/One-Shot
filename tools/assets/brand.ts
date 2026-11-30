// Logo (SVG) and share-card art (1200×630 PNG) built from the display font's pixel glyphs, in the
// game's palette: sodium orange, teal and alarm red on near-black. Original artwork, no domain
// (the name is still a placeholder, docs/spec-client.md Share card).
import { displayBitmap, bitmap, GLYPHS } from './font/glyphs';
import { BAYER4, createImage, encodePng, fillRect, setPixel, type Image } from './lib/png';

const ORANGE = [232, 116, 44];
const TEAL = [27, 155, 143];
const RED = [214, 52, 52];
const CREAM = [240, 232, 214];

type Grid = boolean[][];

/** Lay out text as one pixel grid (display style by default). */
export function textGrid(text: string, display = true): Grid {
  const rows: Grid = Array.from({ length: 9 }, () => []);
  for (const ch of text) {
    const b = display
      ? displayBitmap(ch)
      : GLYPHS[ch] === undefined
        ? null
        : { ...bitmap(GLYPHS[ch] ?? []), advance: 0 };
    if (b === null) continue;
    const adv = display ? b.advance : b.width + 1;
    const x0 = rows[0]?.length ?? 0;
    for (let r = 0; r < 9; r++) {
      const row = rows[r] ?? [];
      for (let c = 0; c < Math.max(adv, b.width); c++) {
        const on = b.rows[r]?.[c] === true;
        if (c < adv) row[x0 + c] = (row[x0 + c] ?? false) || on;
        else if (on) row[x0 + c] = true;
      }
    }
    const width = x0 + adv;
    for (const row of rows) while (row.length < width) row.push(false);
  }
  return rows;
}

function drawGrid(img: Image, g: Grid, x: number, y: number, px: number, color: number[]): void {
  g.forEach((row, r) =>
    row.forEach((on, c) => on && fillRect(img, x + c * px, y + r * px, px, px, color)),
  );
}

/** The logo: "ONE JOB" in orange over a teal offset shadow, with a red underline bar. */
export function logoSvg(): string {
  const g = textGrid('ONE JOB');
  const w = (g[0]?.length ?? 0) + 2;
  const h = 11;
  const rects: string[] = [];
  const runs = (dx: number, dy: number, fill: string): void => {
    g.forEach((row, r) => {
      let c = 0;
      while (c < row.length) {
        if (!row[c]) {
          c++;
          continue;
        }
        let e = c;
        while (row[e]) e++;
        rects.push(
          `<rect x="${c + dx}" y="${r + dy}" width="${e - c}" height="1" fill="${fill}"/>`,
        );
        c = e;
      }
    });
  };
  runs(1, 1, '#1b9b8f');
  runs(0, 0, '#e8742c');
  rects.push(`<rect x="0" y="9" width="${w - 2}" height="1" fill="#d63434"/>`);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 8}" height="${h * 8}" shape-rendering="crispEdges">`,
    '<title>ONE JOB</title>',
    ...rects,
    '</svg>',
    '',
  ].join('\n');
}

/** Dithered vertical gradient between two colours. */
function gradient(img: Image, top: number[], bottom: number[]): void {
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const t =
        y / (img.height - 1) +
        ((BAYER4[((y >> 2) & 3) * 4 + ((x >> 2) & 3)] ?? 0) / 16 - 0.5) * 0.08;
      setPixel(
        img,
        x,
        y,
        top.map((v, k) => Math.round(v + ((bottom[k] ?? 0) - v) * Math.max(0, Math.min(1, t)))),
      );
    }
}

/** Pixel-art masked crew member: balaclava head and shoulders. */
function crewBust(img: Image, x: number, y: number, px: number): void {
  const art = [
    '....######....',
    '...########...',
    '..##########..',
    '..##########..',
    '..#oooooooo#..',
    '..#owpoowpo#..',
    '..##########..',
    '..####mm####..',
    '...########...',
    '....######....',
    '..##########..',
    '.############.',
    '##############',
    '###########sss',
    '##############',
  ];
  const colors: Record<string, number[]> = {
    '#': [38, 40, 46],
    o: [150, 110, 80],
    w: [240, 240, 240],
    p: [20, 20, 24],
    m: [120, 84, 60],
    s: ORANGE,
  };
  art.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      const col = colors[ch];
      if (col !== undefined) fillRect(img, x + c * px, y + r * px, px, px, col);
    }),
  );
}

export function shareCardPng(): Buffer {
  const img = createImage(1200, 630, 3);
  gradient(img, [16, 18, 26], [52, 30, 22]);
  // Sodium-orange and teal light bands, alarm-red rule.
  for (let i = 0; i < 6; i++)
    fillRect(img, 0, 470 + i * 14, 1200, 6, i % 2 === 0 ? [62, 36, 24] : [20, 50, 52]);
  fillRect(img, 0, 452, 1200, 8, RED);
  const logo = textGrid('ONE JOB');
  drawGrid(img, logo, 76, 82, 14, TEAL);
  drawGrid(img, logo, 68, 74, 14, ORANGE);
  drawGrid(img, textGrid('PRACTISE ALL WEEK.'), 76, 270, 5, CREAM);
  drawGrid(img, textGrid('ONE SHOT.'), 76, 330, 5, ORANGE);
  crewBust(img, 900, 212, 16);
  const tag = textGrid('WEEKLY HEIST', false);
  drawGrid(img, tag, 1200 - 64 - (tag[0]?.length ?? 0) * 4, 520, 4, CREAM);
  return encodePng(img);
}
