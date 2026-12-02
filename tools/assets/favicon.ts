// The browser-tab icon: a 16×16 pixel balaclava (the default mask) on a sodium-orange tile, as a
// crisp SVG and a 32×32 PNG fallback. Original pixel art in the game's palette.
import { createImage, encodePng, fillRect } from './lib/png';

/** A row: `left` orange cells, the head, `right` orange cells. */
const row = (left: number, head: string, right: number): string =>
  'o'.repeat(left) + head + 'o'.repeat(right);

/** One character per pixel; '.' is transparent (the tile's rounded corners). */
export const FAVICON_ROWS: readonly string[] = [
  '.' + 'o'.repeat(14) + '.',
  row(7, 'kk', 7), // the knot on top
  row(5, 'kkkkkk', 5),
  row(4, 'khhkkkkk', 4),
  row(3, 'khkkkkkkkk', 3),
  row(3, 'khkkkkkkkk', 3),
  row(3, 'kssssssssk', 3), // eye slit
  row(3, 'kseesseesk', 3),
  row(3, 'kssssssssk', 3),
  row(3, 'kkkkkkkkkk', 3),
  row(3, 'kkkkkkkkkk', 3),
  row(3, 'kkkmmmmkkk', 3), // mouth hole
  row(4, 'kkkkkkkk', 4),
  row(4, 'kkkkkkkk', 4),
  row(2, 'k'.repeat(12), 2), // shoulders
  '.o' + 'k'.repeat(12) + 'o.',
];

export const FAVICON_COLORS: Readonly<Record<string, readonly [number, number, number]>> = {
  o: [232, 116, 44], // sodium orange tile
  k: [29, 31, 36], // black knit
  h: [70, 75, 86], // knit highlight
  s: [217, 163, 122], // skin through the eye slit
  e: [17, 17, 20], // eyes
  m: [168, 68, 58], // lips through the mouth hole
};

const hex = (c: readonly number[]): string =>
  `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** The icon as an SVG of one-pixel runs. */
export function faviconSvg(): string {
  const rects: string[] = [];
  FAVICON_ROWS.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x] ?? '.';
      let end = x + 1;
      while (row[end] === ch) end++;
      const color = FAVICON_COLORS[ch];
      if (color !== undefined) {
        rects.push(`<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${hex(color)}"/>`);
      }
      x = end;
    }
  });
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="32" height="32" shape-rendering="crispEdges">',
    '<title>ONE JOB</title>',
    ...rects,
    '</svg>',
    '',
  ].join('\n');
}

/** The icon at `scale` pixels per cell, transparent corners (32×32 by default). */
export function faviconPng(scale = 2): Buffer {
  const img = createImage(16 * scale, 16 * scale, 4);
  FAVICON_ROWS.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const c = FAVICON_COLORS[ch];
      if (c !== undefined) fillRect(img, x * scale, y * scale, scale, scale, [...c, 255]);
    }),
  );
  return encodePng(img);
}

/**
 * Social profile picture (Instagram, TikTok): the same balaclava on a full orange square, sized
 * so the circle crop keeps the whole head. A 20×20 cell grid: 2 cells each side, the shoulders on
 * the bottom edge. 1080 px by default (54 px a cell).
 */
export function profilePicturePng(cell = 54): Buffer {
  const grid = 20;
  const img = createImage(grid * cell, grid * cell, 3);
  const orange = FAVICON_COLORS['o'] ?? [232, 116, 44];
  fillRect(img, 0, 0, grid * cell, grid * cell, [...orange]);
  FAVICON_ROWS.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.' || ch === 'o') return;
      const c = FAVICON_COLORS[ch];
      if (c !== undefined) fillRect(img, (x + 2) * cell, (y + 4) * cell, cell, cell, [...c]);
    }),
  );
  return encodePng(img);
}
