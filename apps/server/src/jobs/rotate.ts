// Rotation job (docs/spec-server.md "Jobs: Rotation"), run every minute. Idempotent: every step
// is derived from the clock and the database, so running it twice, late, or after an outage
// lands in the same place. Statuses only move forward: scheduled → open → closed → ranked.
// Final ranks need no stored column: once a week is ranked its validated runs never change,
// so the RANK() the boards and results compute is final (GET /results reports `final`).
import { and, eq, gt, inArray, lte, notExists, sql } from 'drizzle-orm';
import { DAY_MS } from '@one-job/shared';
import type { Mailer } from '../auth/mailer';
import type { Db, DbOrTx } from '../db/client';
import { rankedRuns, weeks } from '../db/schema';
import type { JobLog } from './log';
import type { Validator } from './validate';
import {
  MIN_NEW_BUILDINGS_AHEAD,
  lockSchedule,
  newBuildingsAhead,
  topUpSchedule,
} from '../weeks/schedule';

export type { JobLog } from './log';

/** A shot still `started` this long after its last chunk, once the window has closed, is void. */
export const STALE_RUN_MS = 30 * 60_000;

export interface RotationDeps {
  db: Db;
  now: () => number;
  mailer: Mailer;
  /** Where "running out of buildings" alerts go; unset = log a warning instead. */
  alertEmail: string | undefined;
  log: JobLog;
  /** Validates finished runs before a closed week is ranked; omitted, ranking waits for it. */
  validator?: Pick<Validator, 'drain'>;
}

export interface RotationReport {
  scheduled: number[];
  opened: number[];
  closed: number[];
  ranked: number[];
  /** Ids of abandoned shots voided this run. */
  voided: string[];
  newBuildingsAhead: number;
  alerted: boolean;
}

/** Runs still in play: a closed week waits for these before it is ranked. */
const PENDING_RUN = ['started', 'finished'] as const;

/**
 * Moves each week to where the clock says it should be.
 * - open at starts_at (floors then unlock by unlockDay; the routes read the clock for that)
 * - closed at ranked_closes_at
 * - after ranked_closes_at, shots still `started` with no chunk for STALE_RUN_MS are voided
 *   (the shot stays spent: quitting is not a retry)
 * - ranked once it is closed and every run is validated, rejected or voided
 *   (the rotation validates `finished` runs between two calls of this function).
 */
export async function advanceWeeks(
  tx: DbOrTx,
  now: number,
): Promise<Pick<RotationReport, 'opened' | 'closed' | 'ranked' | 'voided'>> {
  const at = new Date(now);
  const id = { id: weeks.id };
  const opened = await tx
    .update(weeks)
    .set({ status: 'open' })
    .where(
      and(eq(weeks.status, 'scheduled'), lte(weeks.startsAt, at), gt(weeks.rankedClosesAt, at)),
    )
    .returning(id);
  const closed = await tx
    .update(weeks)
    .set({ status: 'closed' })
    .where(and(inArray(weeks.status, ['scheduled', 'open']), lte(weeks.rankedClosesAt, at)))
    .returning(id);
  const closedWeeks = tx.select({ id: weeks.id }).from(weeks).where(lte(weeks.rankedClosesAt, at));
  const voided = await tx
    .update(rankedRuns)
    .set({ status: 'voided' })
    .where(
      and(
        eq(rankedRuns.status, 'started'),
        inArray(rankedRuns.weekId, closedWeeks),
        // Raw SQL does not bind Date values, so the cut-off goes in as ISO text.
        sql`coalesce(${rankedRuns.lastChunkAt}, ${rankedRuns.startedAt})
          <= ${new Date(now - STALE_RUN_MS).toISOString()}::timestamptz`,
      ),
    )
    .returning({ id: rankedRuns.id });
  const pending = tx
    .select({ one: rankedRuns.id })
    .from(rankedRuns)
    .where(and(eq(rankedRuns.weekId, weeks.id), inArray(rankedRuns.status, [...PENDING_RUN])));
  const ranked = await tx
    .update(weeks)
    .set({ status: 'ranked' })
    .where(and(eq(weeks.status, 'closed'), notExists(pending)))
    .returning(id);
  const ids = (rows: { id: number }[]) => rows.map((r) => r.id).sort((a, b) => a - b);
  return {
    opened: ids(opened),
    closed: ids(closed),
    ranked: ids(ranked),
    voided: voided.map((r) => r.id).sort(),
  };
}

export interface Rotation {
  run(): Promise<RotationReport>;
}

export function createRotation(deps: RotationDeps): Rotation {
  let lastAlertDay: number | undefined;

  async function alert(ahead: number, now: number): Promise<boolean> {
    const day = Math.floor(now / DAY_MS);
    if (lastAlertDay === day) return false;
    const subject = `ONE JOB: only ${ahead} new building${ahead === 1 ? '' : 's'} scheduled ahead`;
    const text =
      `The schedule has ${ahead} upcoming week(s) with a building that has never run ` +
      `(alert below ${MIN_NEW_BUILDINGS_AHEAD}). Weeks after that repeat old buildings.\n` +
      `Add buildings to content/tiled, run pnpm build:content and pnpm db:seed.`;
    if (deps.alertEmail === undefined) {
      deps.log.warn({ newBuildingsAhead: ahead }, `${subject} (set ALERT_EMAIL to email this)`);
    } else {
      await deps.mailer.send({ to: deps.alertEmail, subject, text, html: `<p>${text}</p>` });
    }
    lastAlertDay = day;
    return true;
  }

  return {
    async run() {
      const now = deps.now();
      const result = await deps.db.transaction(async (tx) => {
        await lockSchedule(tx);
        const added = await topUpSchedule(tx, now);
        const moved = await advanceWeeks(tx, now);
        const ahead = await newBuildingsAhead(tx, now);
        return { scheduled: added.map((w) => w.id), ...moved, newBuildingsAhead: ahead };
      });
      if (deps.validator !== undefined) {
        // Validate outside the schedule lock (replays take CPU time), then rank what is done.
        try {
          await deps.validator.drain();
        } catch (err) {
          deps.log.error({ err }, 'validation failed during rotation');
        }
        const after = await deps.db.transaction(async (tx) => {
          await lockSchedule(tx);
          return advanceWeeks(tx, now);
        });
        result.ranked.push(...after.ranked);
        result.voided.push(...after.voided);
      }
      let alerted = false;
      if (result.newBuildingsAhead < MIN_NEW_BUILDINGS_AHEAD) {
        try {
          alerted = await alert(result.newBuildingsAhead, now);
        } catch (err) {
          deps.log.error({ err }, 'rotation alert email failed');
        }
      }
      const report = { ...result, alerted };
      const changed =
        report.scheduled.length +
        report.opened.length +
        report.closed.length +
        report.ranked.length +
        report.voided.length;
      if (changed > 0) deps.log.info({ rotation: report }, 'rotation changed weeks');
      return report;
    },
  };
}
