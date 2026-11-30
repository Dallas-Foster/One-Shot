// POST /runs/dry (docs/spec-server.md): a dry-run result updates the caller's practice best if
// it is better. Light check: the run is re-simulated only when it would top the practice board,
// against the same served building the client ran (floors sealed and getaway hidden as they
// were when it fetched GET /building/:weekId). Each accepted run earns Loot (first 10 a day).
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import {
  DryRunRequest,
  WEEK_MS,
  getawayOpen,
  unlockedFloorCount,
  type DryRunResponse,
} from '@one-job/shared';
import { assertValidOpts, compareRuns, decodeInputs, type CreateOpts } from '@one-job/sim';
import { requireUser } from '../auth/session';
import type { AppContext } from '../context';
import { practiceBests } from '../db/schema';
import { HttpError, parseBody } from '../http';
import { practiceRank, practiceTop } from '../runs/boards';
import { judge } from '../runs/judge';
import { earnDryRun } from '../shop/loot';
import { serveBuilding } from '../weeks/served-building';
import { findWeek } from '../weeks/store';

export function dryRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.post('/runs/dry', async (req): Promise<DryRunResponse> => {
    const user = await requireUser(ctx, req);
    const body = parseBody(DryRunRequest, req.body);
    const now = ctx.now();
    const week = await findWeek(ctx.db, body.weekId);
    const startsAt = week?.startsAt.getTime() ?? 0;
    if (week === undefined || now < startsAt || now >= startsAt + WEEK_MS) {
      throw new HttpError(409, 'week_closed', 'practice is only open during the week');
    }

    // The building the client was served can only have unlocked less than what is open now.
    const b = await ctx.buildings.get(week.buildingId, week.buildingVersion);
    if (body.unlockedFloors > unlockedFloorCount(b.unlockDay, startsAt, now)) {
      throw new HttpError(400, 'bad_request', 'those floors are not open yet');
    }
    if (body.getawayOpen && !getawayOpen(startsAt, now)) {
      throw new HttpError(400, 'bad_request', 'the getaway is not open yet');
    }
    const served = serveBuilding(b, {
      unlockedFloors: body.unlockedFloors,
      getawayOpen: body.getawayOpen,
    });
    const opts: CreateOpts = {
      seed: body.seed,
      entry: body.entry,
      unlockedFloors: body.unlockedFloors,
      mode: 'dry',
    };
    try {
      assertValidOpts(served, opts);
      if (decodeInputs(body.inputs).length < body.ticks) throw new Error('fewer inputs than ticks');
    } catch (err) {
      throw new HttpError(400, 'bad_request', err instanceof Error ? err.message : 'bad run');
    }

    // Every accepted dry run counts toward today's Loot (the first 10 pay out).
    const earn = (): Promise<number> => ctx.db.transaction((tx) => earnDryRun(tx, user.id, now));

    const claim = { score: body.score, ticks: body.ticks };
    const [own] = await ctx.db
      .select()
      .from(practiceBests)
      .where(and(eq(practiceBests.userId, user.id), eq(practiceBests.weekId, week.id)));
    if (own !== undefined && compareRuns(claim, own) >= 0) {
      const best = { score: own.score, ticks: own.ticks };
      const rank = await practiceRank(ctx.db, week.id, best.score, best.ticks);
      return { improved: false, verified: false, best, rank, lootEarned: await earn() };
    }

    const top = await practiceTop(ctx.db, week.id);
    const wouldTop = top === undefined || compareRuns(claim, top) < 0;
    if (wouldTop) {
      const verdict = judge(served, opts, body.inputs, claim);
      if (!verdict.ok) {
        req.log.warn(
          { userId: user.id, weekId: week.id, reason: verdict.reason },
          'dry run refused',
        );
        throw new HttpError(422, 'claim_mismatch', verdict.reason);
      }
    }

    // Conditional upsert: a concurrent better submission is never overwritten.
    await ctx.db
      .insert(practiceBests)
      .values({
        userId: user.id,
        weekId: week.id,
        score: claim.score,
        ticks: claim.ticks,
        inputs: body.inputs,
        updatedAt: new Date(now),
      })
      .onConflictDoUpdate({
        target: [practiceBests.userId, practiceBests.weekId],
        set: {
          score: claim.score,
          ticks: claim.ticks,
          inputs: body.inputs,
          updatedAt: new Date(now),
        },
        setWhere: sql`${practiceBests.score} < ${claim.score}
          OR (${practiceBests.score} = ${claim.score} AND ${practiceBests.ticks} > ${claim.ticks})`,
      });
    const rank = await practiceRank(ctx.db, week.id, claim.score, claim.ticks);
    return { improved: true, verified: wouldTop, best: claim, rank, lootEarned: await earn() };
  });
}
