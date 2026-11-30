// The week's median time per phase over validated ranked runs (GET /results/:weekId/me), which
// the share card colours each phase against. The SQL mirrors phaseTicks in
// packages/shared/src/phases.ts; medians.test.ts checks the two agree.
import { sql } from 'drizzle-orm';
import type { PhaseMedians } from '@one-job/shared';
import type { DbOrTx } from '../db/client';

type Row = Record<keyof PhaseMedians, number | string | null>;

export async function phaseMedians(db: DbOrTx, weekId: number): Promise<PhaseMedians> {
  const [row] = await db.execute<Row>(sql`
    WITH s AS (
      SELECT (splits->>'vaultReached')::int AS reached,
             (splits->>'vaultOpen')::int AS opened,
             (splits->>'lastLoot')::int AS last_loot,
             (splits->>'end')::int AS ended
      FROM ranked_runs
      WHERE week_id = ${weekId} AND status = 'validated' AND splits IS NOT NULL
    ),
    p AS (
      SELECT reached AS infiltrate,
             opened - reached AS crack,
             CASE WHEN opened IS NOT NULL THEN GREATEST(last_loot, opened) - opened END AS loot,
             ended - CASE WHEN opened IS NOT NULL THEN GREATEST(last_loot, opened) END AS getaway
      FROM s
    )
    SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY infiltrate) AS infiltrate,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY crack) AS crack,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY loot) AS loot,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY getaway) AS getaway
    FROM p`);
  // percentile_cont skips NULLs; an even count averages the middle two, rounded to a tick.
  const tick = (v: number | string | null | undefined): number | null =>
    v === null || v === undefined ? null : Math.round(Number(v));
  return {
    infiltrate: tick(row?.infiltrate),
    crack: tick(row?.crack),
    loot: tick(row?.loot),
    getaway: tick(row?.getaway),
  };
}
