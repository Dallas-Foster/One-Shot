// Manual review of stored ranked runs (tools/replay-check.ts): re-run the validation check and
// return the claim next to the replay. Read-only.
import { and, desc, eq, inArray, type SQL } from 'drizzle-orm';
import type { DbOrTx } from '../db/client';
import { rankedRuns, weeks } from '../db/schema';
import type { BuildingCache } from '../weeks/building-cache';
import { judgeRanked, type Verdict } from './judge';

export interface CheckedRun {
  id: string;
  weekId: number;
  /** `id@version` of the building the run replays against. */
  building: string;
  seed: number;
  entry: number;
  status: string;
  lastTick: number;
  claim: { score: number; ticks: number; hash: number } | null;
}

export interface Review {
  checked: { run: CheckedRun; verdict: Verdict }[];
  /** Requested ids that are not stored. */
  missing: string[];
}

/** By id, or every rejected run (optionally of one week), newest finish first. */
export type ReviewQuery = { ids: string[] } | { rejected: true; week?: number };

export async function reviewRuns(
  db: DbOrTx,
  buildings: BuildingCache,
  q: ReviewQuery,
): Promise<Review> {
  const where: SQL | undefined =
    'ids' in q
      ? inArray(rankedRuns.id, q.ids)
      : and(
          eq(rankedRuns.status, 'rejected'),
          q.week === undefined ? undefined : eq(rankedRuns.weekId, q.week),
        );
  const rows = await db
    .select({ run: rankedRuns, buildingId: weeks.buildingId, version: weeks.buildingVersion })
    .from(rankedRuns)
    .innerJoin(weeks, eq(weeks.id, rankedRuns.weekId))
    .where(where)
    .orderBy(desc(rankedRuns.finishedAt), rankedRuns.id);

  const checked: Review['checked'] = [];
  for (const { run, buildingId, version } of rows) {
    const claim =
      run.claimedScore === null || run.claimedTicks === null || run.claimedHash === null
        ? null
        : { score: run.claimedScore, ticks: run.claimedTicks, hash: run.claimedHash };
    const building = await buildings.get(buildingId, version);
    // An unfinished run has no claim; -1 never matches, so the verdict shows the replay alone.
    const verdict = judgeRanked(building, run, claim ?? { score: -1, ticks: -1, hash: -1 });
    checked.push({
      run: {
        id: run.id,
        weekId: run.weekId,
        building: `${buildingId}@${version}`,
        seed: run.seed,
        entry: run.entry,
        status: run.status,
        lastTick: run.lastTick,
        claim,
      },
      verdict,
    });
  }
  const found = new Set(rows.map((r) => r.run.id));
  const missing = 'ids' in q ? q.ids.filter((id) => !found.has(id)) : [];
  return { checked, missing };
}
