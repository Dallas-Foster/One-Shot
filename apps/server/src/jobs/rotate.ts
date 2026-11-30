// Rotation job (docs/spec-server.md "Jobs: Rotation"), run every minute. Idempotent: every step
// is derived from the clock and the database, so running it twice, late, or after an outage
// lands in the same place. Statuses only move forward: scheduled → open → closed → ranked.
import { and, eq, gt, inArray, lte, notExists } from 'drizzle-orm';
import { DAY_MS } from '@one-job/shared';
import type { Mailer } from '../auth/mailer';
import type { Db, DbOrTx } from '../db/client';
import { rankedRuns, weeks } from '../db/schema';
import {
  MIN_NEW_BUILDINGS_AHEAD,
  lockSchedule,
  newBuildingsAhead,
  topUpSchedule,
} from '../weeks/schedule';

export interface JobLog {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}

export interface RotationDeps {
  db: Db;
  now: () => number;
  mailer: Mailer;
  /** Where "running out of buildings" alerts go; unset = log a warning instead. */
  alertEmail: string | undefined;
  log: JobLog;
}

export interface RotationReport {
  scheduled: number[];
  opened: number[];
  closed: number[];
  ranked: number[];
  newBuildingsAhead: number;
  alerted: boolean;
}

/** Runs still in play: a closed week waits for these before it is ranked. */
const PENDING_RUN = ['started', 'finished'] as const;

/**
 * Moves each week to where the clock says it should be.
 * - open at starts_at (floors then unlock by unlockDay; the routes read the clock for that)
 * - closed at ranked_closes_at
 * - ranked once it is closed and every run is validated, rejected or voided.
 *   T16 adds voiding stale `started` runs and validating `finished` ones before this step.
 */
export async function advanceWeeks(
  tx: DbOrTx,
  now: number,
): Promise<Pick<RotationReport, 'opened' | 'closed' | 'ranked'>> {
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
  return { opened: ids(opened), closed: ids(closed), ranked: ids(ranked) };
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
        report.ranked.length;
      if (changed > 0) deps.log.info({ rotation: report }, 'rotation changed weeks');
      return report;
    },
  };
}
