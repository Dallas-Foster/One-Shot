// pnpm db:seed [--from YYYY-MM-DD]
// Inserts every weekly building in content/buildings (run pnpm build:content first) and
// schedules weeks: this one and the next three. --from sets the Monday of week 1 when nothing
// is scheduled yet (e.g. a launch date). Reads DATABASE_URL from apps/server/.env.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { connectDb } from '../apps/server/src/db/client';
import { syncCatalog } from '../apps/server/src/shop/catalog-sync';
import { seedWeeks } from '../apps/server/src/weeks/seed';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BUILDINGS_DIR = join(ROOT, 'content', 'buildings');

/** Buildings that ship with the client and never rotate as a week (the rookie tutorial). */
export const NOT_WEEKLY = new Set(['rookie']);

/** Every weekly building JSON in `dir`, in file-name order. */
export function readWeeklyBuildings(dir = BUILDINGS_DIR): unknown[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as { id?: unknown })
    .filter((b) => typeof b.id !== 'string' || !NOT_WEEKLY.has(b.id));
}

/** Parses `--from YYYY-MM-DD` into a UTC epoch (checked to be a Monday by the scheduler). */
export function parseFrom(args: readonly string[]): number | undefined {
  const i = args.indexOf('--from');
  if (i < 0) return undefined;
  const value = args[i + 1] ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('--from needs a date: YYYY-MM-DD');
  return Date.parse(`${value}T00:00:00Z`);
}

async function main(): Promise<void> {
  const url = process.env['DATABASE_URL'];
  if (url === undefined) throw new Error('DATABASE_URL is not set (copy apps/server/.env.example)');
  const firstStart = parseFrom(process.argv.slice(2));
  const { db, close } = connectDb(url, { max: 1 });
  try {
    await syncCatalog(db);
    console.log('shop catalog synced');
    const report = await seedWeeks(db, readWeeklyBuildings(), Date.now(), { firstStart });
    for (const b of report.buildings) console.log(`building ${b.id} v${b.version}: ${b.result}`);
    for (const w of report.weeks) {
      console.log(
        `week ${w.id}: ${w.buildingId} v${w.buildingVersion} from ${w.startsAt.toISOString()}`,
      );
    }
    if (report.weeks.length === 0) console.log('schedule already full');
  } finally {
    await close();
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
