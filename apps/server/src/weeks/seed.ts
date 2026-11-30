// What `pnpm db:seed` does (tools/seed-db.ts reads the files and calls this): store every
// building version, then schedule weeks. Safe to run again; it only adds what is missing.
import type { Db } from '../db/client';
import { lockSchedule, topUpSchedule, type TopUpOptions } from './schedule';
import { insertBuilding, type WeekRow } from './store';

export interface SeedReport {
  buildings: { id: string; version: number; result: 'inserted' | 'unchanged' }[];
  weeks: WeekRow[];
}

export async function seedWeeks(
  db: Db,
  contents: readonly unknown[],
  now: number,
  options: TopUpOptions = {},
): Promise<SeedReport> {
  return db.transaction(async (tx) => {
    await lockSchedule(tx);
    const stored: SeedReport['buildings'] = [];
    for (const json of contents) {
      const result = await insertBuilding(tx, json);
      const { id, version } = json as { id: string; version: number };
      stored.push({ id, version, result });
    }
    const weeks = await topUpSchedule(tx, now, options);
    return { buildings: stored, weeks };
  });
}
