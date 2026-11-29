// pnpm build:content: converts content/tiled/*.tmj into content/buildings/*.json and validates each
// building (docs/tiled.md). Exits non-zero, writing nothing for that map, if any map has problems.
//   pnpm build:content            write the JSON
//   pnpm build:content --check    fail if any JSON is missing or out of date (writes nothing)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertMap } from './tiled/convert';
import { formatBuilding } from './tiled/format';
import { asTiledMap, asTiledTileset, type Report, type TiledTileset } from './tiled/tiled-types';
import { checkBuilding } from './tiled/validate';

export const TILED_DIR = fileURLToPath(new URL('../content/tiled', import.meta.url));
export const BUILDINGS_DIR = fileURLToPath(new URL('../content/buildings', import.meta.url));

export type MapResult = { id: string; json: string | null; errors: string[] };

function readJson(path: string, err: Report): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as unknown;
  } catch (e) {
    err(`cannot read ${basename(path)}: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** Converts and validates one .tmj file; json is the building file text, or null on errors. */
export function buildMap(path: string): MapResult {
  const id = basename(path, '.tmj');
  const errors: string[] = [];
  const err: Report = (msg) => {
    errors.push(msg);
  };
  const map = asTiledMap(readJson(path, err), err);
  if (map === null) return { id, json: null, errors };

  const tilesets: TiledTileset[] = map.tilesets.map((ref) => {
    if (ref.source === undefined) return ref; // embedded tileset
    return asTiledTileset(readJson(join(dirname(path), ref.source), err), err) ?? {};
  });
  const { building, errors: convertErrors } = convertMap(map, tilesets, id);
  errors.push(...convertErrors);
  if (building === null) return { id, json: null, errors };
  errors.push(...checkBuilding(building));
  return { id, json: errors.length === 0 ? formatBuilding(building) : null, errors };
}

/** Every map in a folder, in file name order. */
export function buildAll(tiledDir: string): MapResult[] {
  return readdirSync(tiledDir)
    .filter((f) => f.endsWith('.tmj'))
    .sort()
    .map((f) => buildMap(join(tiledDir, f)));
}

function main(): void {
  const check = process.argv.includes('--check');
  const results = buildAll(TILED_DIR);
  let failed = false;
  if (results.length === 0) {
    console.error(`no .tmj maps in ${TILED_DIR}`);
    failed = true;
  }
  if (!check) mkdirSync(BUILDINGS_DIR, { recursive: true });
  for (const r of results) {
    const out = join(BUILDINGS_DIR, `${r.id}.json`);
    if (r.json === null) {
      failed = true;
      console.error(`✗ ${r.id}.tmj\n  - ${r.errors.join('\n  - ')}`);
    } else if (check) {
      const current = existsSync(out) ? readFileSync(out, 'utf8').replace(/\r\n/g, '\n') : null;
      if (current !== r.json) {
        failed = true;
        console.error(
          `✗ ${r.id}.json is ${current === null ? 'missing' : 'out of date'}: run pnpm build:content`,
        );
      } else console.log(`✓ ${r.id}.json is up to date`);
    } else {
      writeFileSync(out, r.json);
      console.log(`✓ ${r.id}.tmj → content/buildings/${r.id}.json`);
    }
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
