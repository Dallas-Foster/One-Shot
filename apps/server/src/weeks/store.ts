// Reading and writing weeks and buildings.
import { isDeepStrictEqual } from 'node:util';
import { and, count, eq, gt, lte, max, ne, sql } from 'drizzle-orm';
import { BuildingJson, WEEK_MS } from '@one-job/shared';
import { assertValidBuilding, type Building } from '@one-job/sim';
import type { DbOrTx } from '../db/client';
import { buildings, rankedRuns, weeks } from '../db/schema';

export type WeekRow = typeof weeks.$inferSelect;

/** The week whose Monday-to-Monday span contains `now`, if one is scheduled. */
export async function findCurrentWeek(db: DbOrTx, now: number): Promise<WeekRow | undefined> {
  const rows = await db
    .select()
    .from(weeks)
    .where(and(lte(weeks.startsAt, new Date(now)), gt(weeks.startsAt, new Date(now - WEEK_MS))))
    .orderBy(sql`${weeks.startsAt} desc`)
    .limit(1);
  return rows[0];
}

export async function findWeek(db: DbOrTx, id: number): Promise<WeekRow | undefined> {
  const rows = await db.select().from(weeks).where(eq(weeks.id, id)).limit(1);
  return rows[0];
}

/** Crews gone in (ranked shots that were not voided) and the best validated score. */
export async function weekStats(
  db: DbOrTx,
  weekId: number,
): Promise<{ crews: number; topTake: number | null }> {
  const [shots] = await db
    .select({ n: count() })
    .from(rankedRuns)
    .where(and(eq(rankedRuns.weekId, weekId), ne(rankedRuns.status, 'voided')));
  const [best] = await db
    .select({ top: max(rankedRuns.score) })
    .from(rankedRuns)
    .where(and(eq(rankedRuns.weekId, weekId), eq(rankedRuns.status, 'validated')));
  return { crews: shots?.n ?? 0, topTake: best?.top ?? null };
}

/** Loads and checks a stored building version. Throws if it is missing or malformed. */
export async function loadBuilding(db: DbOrTx, id: string, version: number): Promise<Building> {
  const rows = await db
    .select({ json: buildings.json })
    .from(buildings)
    .where(and(eq(buildings.id, id), eq(buildings.version, version)))
    .limit(1);
  const row = rows[0];
  if (row === undefined) throw new Error(`building ${id} v${version} is not in the database`);
  return BuildingJson.parse(row.json);
}

/** Building versions never change once a week can point at them: replays depend on it. */
export class BuildingVersionConflict extends Error {}

/**
 * Inserts a building version. Inserting the same JSON again is a no-op; different JSON under
 * an existing id and version throws, because stored weeks replay against that exact version.
 */
export async function insertBuilding(
  db: DbOrTx,
  input: unknown,
): Promise<'inserted' | 'unchanged'> {
  const b = BuildingJson.parse(input);
  assertValidBuilding(b);
  const inserted = await db
    .insert(buildings)
    .values({ id: b.id, version: b.version, name: b.name, json: b })
    .onConflictDoNothing()
    .returning({ id: buildings.id });
  if (inserted.length > 0) return 'inserted';
  const stored = await loadBuilding(db, b.id, b.version);
  if (isDeepStrictEqual(stored, b)) return 'unchanged';
  throw new BuildingVersionConflict(
    `${b.id} v${b.version} is already stored with different content: bump "version" in its Tiled map`,
  );
}
