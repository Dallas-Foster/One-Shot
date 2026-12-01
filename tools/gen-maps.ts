// Writes content/tiled/<id>.tmj for every generated building map (tools/maps/), as a complete
// Tiled document so the map still opens and edits in Tiled. Then run `pnpm build:content`.
//   pnpm build:maps
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BUILDING_001 } from './maps/building-001';
import { BUILDING_002 } from './maps/building-002';
import { BUILDING_003 } from './maps/building-003';
import { specToTiled, type MapSpec } from './maps/to-tiled';
import type { TiledLayer } from './tiled/tiled-types';

export const SPECS: readonly MapSpec[] = [BUILDING_001, BUILDING_002, BUILDING_003];

/** Add the fields Tiled itself writes (ids, visibility, editor settings). */
export function tiledDocument(spec: MapSpec): Record<string, unknown> {
  const map = specToTiled(spec);
  let layerId = 1;
  let maxObject = 0;
  const dress = (l: TiledLayer): Record<string, unknown> => {
    for (const o of l.objects ?? []) maxObject = Math.max(maxObject, o.id);
    const base = {
      id: layerId++,
      name: l.name,
      type: l.type,
      opacity: 1,
      visible: true,
      x: 0,
      y: 0,
    };
    if (l.type === 'group') return { ...base, layers: (l.layers ?? []).map(dress) };
    if (l.type === 'objectgroup')
      return {
        ...base,
        draworder: 'topdown',
        objects: (l.objects ?? []).map((o) => ({ rotation: 0, type: '', visible: true, ...o })),
      };
    return { ...base, width: l.width, height: l.height, data: l.data };
  };
  const layers = map.layers.map(dress);
  return {
    compressionlevel: -1,
    height: map.height,
    infinite: false,
    layers,
    nextlayerid: layerId,
    nextobjectid: maxObject + 1,
    orientation: 'orthogonal',
    properties: map.properties,
    renderorder: 'right-down',
    tiledversion: '1.11.0',
    tileheight: map.tileheight,
    tilesets: map.tilesets,
    tilewidth: map.tilewidth,
    type: 'map',
    version: '1.10',
    width: map.width,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const spec of SPECS) {
    const url = new URL(`../content/tiled/${spec.id}.tmj`, import.meta.url);
    writeFileSync(url, `${JSON.stringify(tiledDocument(spec), null, 1)}\n`);
    console.log(`✓ tools/maps → content/tiled/${spec.id}.tmj`);
  }
}
