// The ranked shot (docs/spec-server.md "API endpoints", "Anti-cheat and integrity"):
// POST /runs/ranked/start, POST /runs/ranked/:id/chunk, GET /runs/ranked/active,
// POST /runs/ranked/:id/finish. The shot is spent at start; inputs only ever come from the
// stored log, so reloading resumes the run rather than retrying it.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  ChunkRequest,
  FinishRequest,
  RUN_MAX_TICKS,
  RankedRunParams,
  LOOT,
  RankedStartRequest,
  rankedWindowOpen,
  type ActiveRunResponse,
  type ChunkResponse,
  type FinishResponse,
  type RankedRunInfo,
  type RankedStartResponse,
} from '@one-job/shared';
import { MAX_TICKS, decodeInputs } from '@one-job/sim';
import { requireMember } from '../auth/session';
import type { AppContext } from '../context';
import { HttpError, parseBody } from '../http';
import { addLoot } from '../shop/loot';
import {
  appendChunk,
  countRuns,
  findActiveRun,
  findRankedRun,
  insertRankedRun,
  markFinished,
  rankAmongValidated,
  type RankedRunRow,
} from '../runs/store';
import { findCurrentWeek, findWeek } from '../weeks/store';

// The shared schemas cap ticks at the sim's tick cap.
const tickCapsAgree: typeof MAX_TICKS extends typeof RUN_MAX_TICKS ? true : false = true;
void tickCapsAgree;

export function rankedRoutes(app: FastifyInstance, ctx: AppContext): void {
  /** What a client needs to (re)create the run, from the run row and its week. */
  async function runInfo(run: RankedRunRow): Promise<RankedRunInfo> {
    const week = await findWeek(ctx.db, run.weekId);
    if (week === undefined) throw new HttpError(500, 'internal', 'run without a week');
    const b = await ctx.buildings.get(week.buildingId, week.buildingVersion);
    return {
      runId: run.id,
      weekId: run.weekId,
      entry: run.entry,
      seed: run.seed,
      unlockedFloors: b.floors.length,
      buildingId: week.buildingId,
      buildingVersion: week.buildingVersion,
    };
  }

  /** The caller's own run. Someone else's run looks the same as a missing one. */
  async function ownRun(req: FastifyRequest): Promise<RankedRunRow> {
    const user = await requireMember(ctx, req);
    const { id } = parseBody(RankedRunParams, req.params);
    const run = await findRankedRun(ctx.db, id);
    if (run === undefined || run.userId !== user.id) {
      throw new HttpError(404, 'not_found', 'no such run');
    }
    return run;
  }

  app.post('/runs/ranked/start', async (req): Promise<RankedStartResponse> => {
    const user = await requireMember(ctx, req);
    const { entry } = parseBody(RankedStartRequest, req.body);
    const now = ctx.now();
    const week = await findCurrentWeek(ctx.db, now);
    if (week === undefined || !rankedWindowOpen(week.startsAt.getTime(), now)) {
      throw new HttpError(409, 'ranked_closed', 'the ranked window is closed');
    }
    const b = await ctx.buildings.get(week.buildingId, week.buildingVersion);
    if (entry >= b.entries.length) throw new HttpError(400, 'bad_request', 'no such entry');
    // Spending the shot earns its Loot in the same transaction.
    const run = await ctx.db.transaction(async (tx) => {
      const row = await insertRankedRun(tx, {
        userId: user.id,
        weekId: week.id,
        entry,
        seed: ctx.randomSeed(),
        startedAt: new Date(now),
      });
      if (row !== null) await addLoot(tx, user.id, LOOT.shot);
      return row;
    });
    if (run === null) throw new HttpError(409, 'shot_taken', 'you have taken your shot this week');
    req.log.info({ runId: run.id, weekId: week.id }, 'ranked shot started');
    return runInfo(run);
  });

  app.post('/runs/ranked/:id/chunk', async (req): Promise<ChunkResponse> => {
    const run = await ownRun(req);
    const body = parseBody(ChunkRequest, req.body);
    if (run.status !== 'started') throw new HttpError(409, 'run_not_active', 'run is over');
    if (body.fromTick !== run.lastTick) {
      throw new HttpError(
        409,
        'out_of_order',
        `expected fromTick ${run.lastTick}, got ${body.fromTick}`,
      );
    }
    let inputs: number[];
    try {
      inputs = decodeInputs(body.inputs);
    } catch (err) {
      throw new HttpError(400, 'bad_request', err instanceof Error ? err.message : 'bad inputs');
    }
    if (inputs.length === 0) throw new HttpError(400, 'bad_request', 'empty chunk');
    if (run.lastTick + inputs.length > MAX_TICKS) {
      throw new HttpError(400, 'bad_request', `a run has at most ${MAX_TICKS} ticks`);
    }
    const lastTick = await appendChunk(ctx.db, run, inputs, new Date(ctx.now()));
    if (lastTick === null) {
      // Another request appended or finished first; the client re-syncs from /active.
      throw new HttpError(409, 'out_of_order', 'the run changed; fetch /runs/ranked/active');
    }
    return { lastTick };
  });

  app.get('/runs/ranked/active', async (req): Promise<ActiveRunResponse> => {
    const user = await requireMember(ctx, req);
    const run = await findActiveRun(ctx.db, user.id);
    if (run === undefined) return { run: null };
    return {
      run: {
        ...(await runInfo(run)),
        inputs: run.inputs,
        lastTick: run.lastTick,
        startedAt: run.startedAt.toISOString(),
      },
    };
  });

  app.post('/runs/ranked/:id/finish', async (req): Promise<FinishResponse> => {
    const run = await ownRun(req);
    const claim = parseBody(FinishRequest, req.body);
    let status = run.status;
    if (status === 'started') {
      if (claim.ticks > run.lastTick) {
        throw new HttpError(
          409,
          'inputs_incomplete',
          `claimed ${claim.ticks} ticks but only ${run.lastTick} are stored; upload them first`,
        );
      }
      if (!(await markFinished(ctx.db, run.id, claim, new Date(ctx.now())))) {
        throw new HttpError(409, 'run_not_active', 'the run changed; try again');
      }
      status = 'finished';
      ctx.validator.kick();
    } else if (!sameClaim(run, claim) || status === 'voided') {
      throw new HttpError(409, 'run_not_active', 'run is over');
    }
    // A repeated finish with the same claim (an offline retry) answers like the first.
    const [provisionalRank, crews] = await Promise.all([
      rankAmongValidated(ctx.db, run.weekId, claim.score, claim.ticks),
      countRuns(ctx.db, run.weekId, 'not-voided'),
    ]);
    return { runId: run.id, status, provisionalRank, crews };
  });
}

function sameClaim(run: RankedRunRow, c: FinishRequest): boolean {
  return run.claimedScore === c.score && run.claimedTicks === c.ticks && run.claimedHash === c.hash;
}
