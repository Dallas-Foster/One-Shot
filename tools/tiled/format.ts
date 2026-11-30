// Building JSON as written to content/buildings: one tile row per line and one entity per line,
// so diffs of a re-exported map stay readable.
import type { Building } from '../../packages/sim/src/types';

/** A value on one line: arrays as [a, b], objects as { "k": v }. */
export function inline(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(inline).join(', ')}]`;
  if (typeof v === 'object' && v !== null) {
    const fields = Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`);
    return fields.length === 0 ? '{}' : `{ ${fields.join(', ')} }`;
  }
  return JSON.stringify(v);
}

function list(items: readonly unknown[], indent: string): string {
  if (items.length === 0) return '[]';
  return `[\n${items.map((x) => `${indent}  ${inline(x)}`).join(',\n')}\n${indent}]`;
}

function floors(b: Building): string {
  const blocks = b.floors.map((f) => {
    const rows: string[] = [];
    for (let y = 0; y < f.height; y++) {
      rows.push(`        ${f.tiles.slice(y * f.width, (y + 1) * f.width).join(', ')}`);
    }
    return [
      '    {',
      `      "width": ${f.width},`,
      `      "height": ${f.height},`,
      `      "tiles": [\n${rows.join(',\n')}\n      ]`,
      '    }',
    ].join('\n');
  });
  return `[\n${blocks.join(',\n')}\n  ]`;
}

/** The file text for a building, keys in the spec's order, ending with a newline. */
export function formatBuilding(b: Building): string {
  const fields: [string, string][] = [
    ['id', inline(b.id)],
    ['name', inline(b.name)],
    ['version', inline(b.version)],
    ['floors', floors(b)],
    ['unlockDay', inline(b.unlockDay)],
    ['entries', list(b.entries, '  ')],
    ['guards', list(b.guards, '  ')],
    ['cameras', list(b.cameras, '  ')],
    ['keycards', list(b.keycards, '  ')],
    ['loot', list(b.loot, '  ')],
    ['vault', inline(b.vault)],
    ['exits', list(b.exits, '  ')],
    ['policeSpawns', list(b.policeSpawns, '  ')],
    ['decor', list(b.decor ?? [], '  ')],
  ];
  return `{\n${fields.map(([k, v]) => `  ${JSON.stringify(k)}: ${v}`).join(',\n')}\n}\n`;
}
