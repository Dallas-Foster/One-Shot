// Reading and writing ranked_runs (docs/spec-server.md "ranked_runs"). Writes that depend on the
// row's current state are compare-and-swap updates, so concurrent requests cannot both win.
import { and, count, desc, eq, gt, lt, ne, or } from 'drizzle-orm';
import { decodeInputs, encodeInputs } from '@one-job/sim';
import type { DbOrTx } from '../db/client';
import { rankedRuns } from '../db/schema';

export type RankedRunRow = typeof rankedRuns.$inferSelect;

/** Inserts the shot, or returns null when this user already has one for the week. */
export async function insertRankedRun(
  db: DbOrTx,
  values: { userId: string; weekId: number; entry: number; seed: number; startedAt: Date },
): Promise<RankedRunRow | null> {
  // ON CONFLICT rather than catching the error, so it is safe inside a transaction.
  const [row] = await db
    .insert(rankedRuns)
    .values(values)
    .onConflictDoNothing({ target: [rankedRuns.userId, rankedRuns.weekId] })
    .returning();
  return row ?? null;
}

export async function findRankedRun(db: DbOrTx, id: string): Promise<RankedRunRow | undefined> {
  const rows = await db.select().from(rankedRuns).where(eq(rankedRuns.id, id)).limit(1);
  return rows[0];
}

export async function findUserWeekRun(
  db: DbOrTx,
  userId: string,
  weekId: number,
): Promise<RankedRunRow | undefined> {
  const rows = await db
    .select()
    .from(rankedRuns)
    .where(and(eq(rankedRuns.userId, userId), eq(rankedRuns.weekId, weekId)))
    .limit(1);
  return rows[0];
}

/** The user's started, unfinished shot (the most recent if, oddly, there are several). */
export async function findActiveRun(db: DbOrTx, userId: string): Promise<RankedRunRow | undefined> {
  const rows = await db
    .select()
    .from(rankedRuns)
    .where(and(eq(rankedRuns.userId, userId), eq(rankedRuns.status, 'started')))
    .orderBy(desc(rankedRuns.startedAt))
    .limit(1);
  return rows[0];
}

/** Stored inputs followed by `more`, as one encodeInputs string. */
export function mergeInputs(stored: string, more: readonly number[]): string {
  const all = stored === '' ? [] : decodeInputs(stored);
  for (const input of more) all.push(input);
  return encodeInputs(all);
}

/**
 * Appends a chunk if the run is still `started` and its stored inputs end exactly at
 * `run.lastTick` (i.e. nobody appended since `run` was read). Returns the new lastTick, or
 * null when the run moved on in between.
 */
export async function appendChunk(
  db: DbOrTx,
  run: RankedRunRow,
  inputs: readonly number[],
  at: Date,
): Promise<number | null> {
  const lastTick = run.lastTick + inputs.length;
  const rows = await db
    .update(rankedRuns)
    .set({ inputs: mergeInputs(run.inputs, inputs), lastTick, lastChunkAt: at })
    .where(
      and(
        eq(rankedRuns.id, run.id),
        eq(rankedRuns.status, 'started'),
        eq(rankedRuns.lastTick, run.lastTick),
      ),
    )
    .returning({ id: rankedRuns.id });
  return rows.length > 0 ? lastTick : null;
}

/** Marks a started run finished with its claim. False if it was no longer `started`. */
export async function markFinished(
  db: DbOrTx,
  id: string,
  claim: { score: number; ticks: number; hash: number },
  at: Date,
): Promise<boolean> {
  const rows = await db
    .update(rankedRuns)
    .set({
      status: 'finished',
      claimedScore: claim.score,
      claimedTicks: claim.ticks,
      claimedHash: claim.hash,
      finishedAt: at,
    })
    .where(and(eq(rankedRuns.id, id), eq(rankedRuns.status, 'started')))
    .returning({ id: rankedRuns.id });
  return rows.length > 0;
}

/** Validated runs this week that rank strictly above (score, ticks). */
const betterThan = (weekId: number, score: number, ticks: number) =>
  and(
    eq(rankedRuns.weekId, weekId),
    eq(rankedRuns.status, 'validated'),
    or(gt(rankedRuns.score, score), and(eq(rankedRuns.score, score), lt(rankedRuns.ticks, ticks))),
  );

/** 1 + the validated runs that beat (score, ticks): equal runs share a rank. */
export async function rankAmongValidated(
  db: DbOrTx,
  weekId: number,
  score: number,
  ticks: number,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(rankedRuns)
    .where(betterThan(weekId, score, ticks));
  return (row?.n ?? 0) + 1;
}

export async function countRuns(
  db: DbOrTx,
  weekId: number,
  which: 'validated' | 'not-voided',
): Promise<number> {
  const status =
    which === 'validated' ? eq(rankedRuns.status, 'validated') : ne(rankedRuns.status, 'voided');
  const [row] = await db
    .select({ n: count() })
    .from(rankedRuns)
    .where(and(eq(rankedRuns.weekId, weekId), status));
  return row?.n ?? 0;
}

/**
 * Validated runs above (score, ticks): the nearest one (the player directly above) and the
 * best one (#1). Both undefined when nobody is strictly ahead.
 */
export async function rivalsAbove(
  db: DbOrTx,
  weekId: number,
  score: number,
  ticks: number,
): Promise<{ above: RankedRunRow | undefined; top: RankedRunRow | undefined }> {
  const where = betterThan(weekId, score, ticks);
  const [above] = await db
    .select()
    .from(rankedRuns)
    .where(where)
    .orderBy(rankedRuns.score, desc(rankedRuns.ticks), desc(rankedRuns.validatedAt))
    .limit(1);
  const [top] = await db
    .select()
    .from(rankedRuns)
    .where(where)
    .orderBy(desc(rankedRuns.score), rankedRuns.ticks, rankedRuns.validatedAt)
    .limit(1);
  return { above, top };
}
