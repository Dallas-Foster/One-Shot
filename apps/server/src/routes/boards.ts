// GET /boards/:weekId and GET /results/:weekId/me (docs/spec-server.md "API endpoints").
import type { FastifyInstance } from 'fastify';
import {
  BoardQuery,
  SplitsJson,
  WeekIdParams,
  type BoardKind,
  type BoardResponse,
  type ResultsResponse,
  type Rival,
} from '@one-job/shared';
import { requireMember, requireUser } from '../auth/session';
import { findUser } from '../auth/users';
import type { AppContext } from '../context';
import { HttpError, parseBody } from '../http';
import { loadBoard } from '../runs/boards';
import { phaseMedians } from '../runs/medians';
import {
  countRuns,
  findUserWeekRun,
  rankAmongValidated,
  rivalsAbove,
  type RankedRunRow,
} from '../runs/store';
import { findWeek } from '../weeks/store';

export function boardRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/boards/:weekId', async (req): Promise<BoardResponse> => {
    const user = await requireUser(ctx, req);
    const { weekId } = parseBody(WeekIdParams, req.params);
    const query = parseBody(BoardQuery, req.query);
    const week = await findWeek(ctx.db, weekId);
    if (week === undefined || week.startsAt.getTime() > ctx.now()) {
      throw new HttpError(404, 'not_found', 'no such week');
    }
    if (query.scope === 'practice' && query.board === 'ranked') {
      throw new HttpError(400, 'bad_request', 'scope=practice is the practice board');
    }
    const scope = query.scope === 'friends' ? 'friends' : 'global';
    const board: BoardKind =
      query.scope === 'practice'
        ? 'practice'
        : (query.board ?? (scope === 'global' ? 'ranked' : 'practice'));
    const rows = await loadBoard(
      ctx.db,
      { weekId, board, ...(scope === 'friends' ? { friendsOf: user.id } : {}) },
      user.id,
      query.around === 'me',
    );
    return { weekId, scope, board, ...rows };
  });

  app.get('/results/:weekId/me', async (req): Promise<ResultsResponse> => {
    const user = await requireMember(ctx, req);
    const { weekId } = parseBody(WeekIdParams, req.params);
    const week = await findWeek(ctx.db, weekId);
    const run = week && (await findUserWeekRun(ctx.db, user.id, weekId));
    if (week === undefined || run === undefined) {
      throw new HttpError(404, 'not_found', 'no shot that week');
    }
    const { claimedScore, claimedTicks } = run;
    const [crews, medians, provisionalRank] = await Promise.all([
      countRuns(ctx.db, weekId, 'not-voided'),
      phaseMedians(ctx.db, weekId),
      claimedScore === null || claimedTicks === null
        ? null
        : rankAmongValidated(ctx.db, weekId, claimedScore, claimedTicks),
    ]);
    const base = {
      weekId,
      runId: run.id,
      status: run.status,
      final: week.status === 'ranked',
      claimedScore,
      claimedTicks,
      provisionalRank,
      crews,
      medians,
    };
    if (run.status !== 'validated' || run.score === null || run.ticks === null) {
      return { ...base, result: null, above: null, top: null };
    }
    const { score, ticks } = run;
    const [rank, of, rivals] = await Promise.all([
      rankAmongValidated(ctx.db, weekId, score, ticks),
      countRuns(ctx.db, weekId, 'validated'),
      rivalsAbove(ctx.db, weekId, score, ticks),
    ]);
    return {
      ...base,
      result: {
        score,
        ticks,
        clean: run.clean ?? false,
        caught: run.caught ?? false,
        splits: SplitsJson.parse(run.splits),
        rank,
        of,
      },
      above: await rival(rivals.above),
      top: await rival(rivals.top),
    };
  });

  async function rival(run: RankedRunRow | undefined): Promise<Rival | null> {
    if (run === undefined || run.score === null || run.ticks === null) return null;
    const [user, rank] = await Promise.all([
      findUser(ctx.db, run.userId),
      rankAmongValidated(ctx.db, run.weekId, run.score, run.ticks),
    ]);
    return {
      displayName: user?.displayName ?? 'Unknown crew',
      rank,
      score: run.score,
      ticks: run.ticks,
      splits: SplitsJson.parse(run.splits),
    };
  }
}
