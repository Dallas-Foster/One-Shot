// Keeping weeks scheduled ahead (docs/spec-server.md "Jobs: Rotation").
// Week numbers run 1, 2, 3 … in start order; weeks never overlap and none is created in the past.
import { asc, desc, sql } from 'drizzle-orm';
import { WEEK_MS, isWeekStart, weekStart, weekTimes } from '@one-job/shared';
import type { DbOrTx } from '../db/client';
import { buildings, weeks } from '../db/schema';
import type { WeekRow } from './store';

/** Weeks kept scheduled, counting the current one: this week and the next three. */
export const SCHEDULE_WEEKS = 4;
/** Alert when fewer upcoming weeks than this bring a building that has never run. */
export const MIN_NEW_BUILDINGS_AHEAD = 2;

/** Serialises everything that writes the schedule (the job, the seed script, other instances). */
export async function lockSchedule(tx: DbOrTx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('one-job:schedule'))`);
}

interface Candidate {
  id: string;
  version: number;
}

/**
 * The building for the next week: one that has never been scheduled (lowest id first), or if
 * every building has run, the one that ran longest ago, so the game never goes dark.
 */
export function pickBuilding(
  candidates: readonly Candidate[],
  lastUsed: ReadonlyMap<string, number>,
): Candidate | undefined {
  const byId = [...candidates].sort((a, b) => a.id.localeCompare(b.id));
  const fresh = byId.find((c) => !lastUsed.has(c.id));
  if (fresh !== undefined) return fresh;
  let best: Candidate | undefined;
  for (const c of byId) {
    if (best === undefined || (lastUsed.get(c.id) ?? 0) < (lastUsed.get(best.id) ?? 0)) best = c;
  }
  return best;
}

export interface TopUpOptions {
  /** Monday 00:00 UTC for week 1 when nothing is scheduled yet (default: this week). */
  firstStart?: number;
}

/**
 * Schedules weeks until SCHEDULE_WEEKS of them start this week or later. Each new week takes
 * the latest version of the building pickBuilding chooses. Returns the weeks it added.
 * Call inside a transaction holding lockSchedule.
 */
export async function topUpSchedule(
  tx: DbOrTx,
  now: number,
  options: TopUpOptions = {},
): Promise<WeekRow[]> {
  const current = weekStart(now);
  const first = options.firstStart ?? current;
  if (!isWeekStart(first)) throw new RangeError('firstStart must be a Monday 00:00 UTC');

  const existing = await tx.select().from(weeks).orderBy(asc(weeks.startsAt));
  const candidates: Candidate[] = await tx
    .selectDistinctOn([buildings.id], { id: buildings.id, version: buildings.version })
    .from(buildings)
    .orderBy(asc(buildings.id), desc(buildings.version));

  const lastUsed = new Map<string, number>();
  for (const w of existing) lastUsed.set(w.buildingId, w.startsAt.getTime());
  let last = existing.at(-1);
  let lastId = existing.reduce((m, w) => Math.max(m, w.id), 0);
  let ahead = existing.filter((w) => w.startsAt.getTime() >= current).length;

  const added: WeekRow[] = [];
  while (ahead < SCHEDULE_WEEKS) {
    const pick = pickBuilding(candidates, lastUsed);
    if (pick === undefined) break;
    const startsAt =
      last === undefined ? first : Math.max(last.startsAt.getTime() + WEEK_MS, current);
    const t = weekTimes(startsAt);
    const [row] = await tx
      .insert(weeks)
      .values({
        id: lastId + 1,
        buildingId: pick.id,
        buildingVersion: pick.version,
        startsAt: new Date(t.startsAt),
        rankedOpensAt: new Date(t.rankedOpensAt),
        rankedClosesAt: new Date(t.rankedClosesAt),
        status: 'scheduled',
      })
      .returning();
    if (row === undefined) throw new Error('week insert returned nothing');
    added.push(row);
    lastUsed.set(pick.id, startsAt);
    last = row;
    lastId = row.id;
    if (startsAt >= current) ahead++;
  }
  return added;
}

/** Upcoming weeks (starting after `now`) that debut a building no earlier week used. */
export async function newBuildingsAhead(tx: DbOrTx, now: number): Promise<number> {
  const rows = await tx
    .select({ buildingId: weeks.buildingId, startsAt: weeks.startsAt })
    .from(weeks)
    .orderBy(asc(weeks.startsAt));
  const seen = new Set<string>();
  let n = 0;
  for (const w of rows) {
    if (!seen.has(w.buildingId) && w.startsAt.getTime() > now) n++;
    seen.add(w.buildingId);
  }
  return n;
}
