// Validation job (docs/spec-server.md "Jobs: Validation"): every `finished` ranked run is
// re-simulated with replay() against the week's stored building version, seed, entry and the
// stored inputs. A match copies the results and sets `validated` (and pays the clean-getaway
// Loot bonus, docs/spec-money.md); anything else is `rejected`
// with a log line for manual review (tools/replay-check.ts re-runs the check).
//
// POST /runs/ranked/:id/finish kicks the validator; the rotation job drains it every minute as
// a fallback. Each run is claimed with FOR UPDATE SKIP LOCKED, so several workers or processes
// never validate the same run twice.
import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { rankedRuns, weeks } from '../db/schema';
import { LOOT } from '@one-job/shared';
import { judgeRanked } from '../runs/judge';
import { addLoot } from '../shop/loot';
import type { BuildingCache } from '../weeks/building-cache';
import type { JobLog } from './log';
import type { ServerTelemetry } from '../telemetry';

export interface ValidatorDeps {
  db: Db;
  buildings: BuildingCache;
  now: () => number;
  log: JobLog;
  /** Verdict events and failures (optional: tests leave it out). */
  telemetry?: ServerTelemetry;
}

export interface ValidationOutcome {
  runId: string;
  status: 'validated' | 'rejected';
  /** Why a run was rejected. */
  reason?: string;
}

/**
 * Validates the oldest finished run nobody else is working on. Returns null when there is none.
 * Throws (leaving the run `finished` for a later retry) if its building cannot be loaded.
 */
export async function validateNext(deps: ValidatorDeps): Promise<ValidationOutcome | null> {
  return deps.db.transaction(async (tx) => {
    const [row] = await tx
      .select({ run: rankedRuns, buildingId: weeks.buildingId, version: weeks.buildingVersion })
      .from(rankedRuns)
      .innerJoin(weeks, eq(weeks.id, rankedRuns.weekId))
      .where(eq(rankedRuns.status, 'finished'))
      .orderBy(asc(rankedRuns.finishedAt))
      .limit(1)
      .for('update', { of: rankedRuns, skipLocked: true });
    if (row === undefined) return null;
    const { run } = row;

    const building = await deps.buildings.get(row.buildingId, row.version);
    const claim = {
      score: run.claimedScore ?? -1,
      ticks: run.claimedTicks ?? -1,
      hash: run.claimedHash ?? -1,
    };
    const verdict = judgeRanked(building, run, claim);
    const at = new Date(deps.now());

    if (verdict.ok) {
      const r = verdict.result;
      await tx
        .update(rankedRuns)
        .set({
          status: 'validated',
          score: r.score,
          ticks: r.ticks,
          clean: r.clean,
          caught: r.caught,
          splits: r.splits,
          validatedAt: at,
        })
        .where(eq(rankedRuns.id, run.id));
      // A clean getaway on the shot (escaped without raising the alarm) earns its Loot bonus.
      if (r.clean && !r.caught) await addLoot(tx, run.userId, LOOT.cleanGetaway);
      deps.telemetry?.event('shot_validated', { score: r.score, ticks: r.ticks });
      return { runId: run.id, status: 'validated' };
    }

    await tx
      .update(rankedRuns)
      .set({ status: 'rejected', validatedAt: at })
      .where(eq(rankedRuns.id, run.id));
    deps.log.warn(
      {
        runId: run.id,
        userId: run.userId,
        weekId: run.weekId,
        building: `${row.buildingId}@${row.version}`,
        claim,
        replayed: verdict.result && {
          score: verdict.result.score,
          ticks: verdict.result.ticks,
          hash: verdict.result.finalHash,
        },
        reason: verdict.reason,
      },
      'ranked run rejected: manual review (pnpm replay-check <runId>)',
    );
    deps.telemetry?.event('shot_rejected', { reason: verdict.reason ?? 'unknown' });
    return { runId: run.id, status: 'rejected', reason: verdict.reason };
  });
}

export interface Validator {
  /** Validate pending runs in the background (errors are logged). */
  kick(): void;
  /** Validate every pending run; resolves with what this call validated. */
  drain(): Promise<ValidationOutcome[]>;
  /** Resolves once no validation started by this validator is running. */
  idle(): Promise<void>;
}

/** Drains one at a time: calls queue behind each other, so a process replays one run at once. */
export function createValidator(deps: ValidatorDeps): Validator {
  let chain: Promise<unknown> = Promise.resolve();

  const drain = (): Promise<ValidationOutcome[]> => {
    const run = chain.then(async () => {
      const done: ValidationOutcome[] = [];
      for (;;) {
        const outcome = await validateNext(deps);
        if (outcome === null) return done;
        done.push(outcome);
        // Let requests in between replays (each costs up to ~0.5 s of CPU).
        await new Promise((resolve) => setImmediate(resolve));
      }
    });
    chain = run.catch(() => undefined);
    return run;
  };

  return {
    kick() {
      drain().catch((err: unknown) => {
        deps.log.error({ err }, 'validation failed');
        deps.telemetry?.error(err, { job: 'validate' });
      });
    },
    drain,
    async idle() {
      await chain;
    },
  };
}
