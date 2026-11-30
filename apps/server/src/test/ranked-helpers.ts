// Shared setup for the ranked, validation, board and dry-run tests: the sim's tiny test building
// as week 1 and its golden runs (packages/sim/test/fixtures), recorded with mode 'ranked' and
// every floor open, which is exactly how the server replays a ranked shot.
import type { LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import {
  BuildingJson,
  ChunkResponse,
  ErrorResponse,
  FinishResponse,
  RankedStartResponse,
  type ApiErrorCode,
} from '@one-job/shared';
import { decodeInputs, encodeInputs, type CreateOpts, type ReplayResult } from '@one-job/sim';
import golden from '../../../../packages/sim/test/fixtures/golden-runs.json';
import tiny from '../../../../packages/sim/test/fixtures/tiny-building.json';
import { seedWeeks } from '../weeks/seed';
import { bearer, newMember, type TestHarness } from './helpers';
import { MON, at } from './weeks-helpers';

export const TINY = BuildingJson.parse(tiny);

export type GoldenRun = {
  name: string;
  opts: CreateOpts;
  inputs: string;
  expected: ReplayResult;
};
const runs = golden.runs as GoldenRun[];
export const GOLDEN = {
  clean: runs[0] as GoldenRun,
  dial: runs[1] as GoldenRun,
  drill: runs[2] as GoldenRun,
};

/** Friday noon of week 1: inside the ranked window. */
export const FRIDAY = at(4, 12);

/**
 * Seeds handed out to new ranked runs, in order. Tests push the golden run's seed before
 * starting it; an empty queue gives 1.
 */
export const seedQueue: number[] = [];
export const nextSeed = () => seedQueue.shift() ?? 1;

/** Week 1 = the tiny building, starting Monday 30 November 2026. */
export async function seedTinyWeek(t: TestHarness, now = FRIDAY): Promise<void> {
  t.clock.now = now;
  seedQueue.length = 0;
  await seedWeeks(t.db, [TINY], now, { firstStart: MON });
}

/** A signed-in player with helpers for the ranked endpoints. */
export async function player(t: TestHarness, email: string) {
  const { token, user } = await newMember(t, email);
  const headers = bearer(token);
  const post = (url: string, payload: object) =>
    t.app.inject({ method: 'POST', url, headers, payload });
  const get = (url: string) => t.app.inject({ method: 'GET', url, headers });
  return {
    token,
    user,
    headers,
    post,
    get,
    async start(run: GoldenRun): Promise<RankedStartResponse> {
      seedQueue.push(run.opts.seed);
      const res = await post('/runs/ranked/start', { entry: run.opts.entry });
      expect(res.statusCode, res.body).toBe(200);
      return RankedStartResponse.parse(res.json());
    },
    chunk: (runId: string, fromTick: number, inputs: readonly number[]) =>
      post(`/runs/ranked/${runId}/chunk`, { fromTick, inputs: encodeInputs(inputs) }),
    /** Uploads inputs[from…to) in 2-second (60-tick) chunks, like the client. */
    async upload(runId: string, inputs: readonly number[], from = 0, to = inputs.length) {
      for (let tick = from; tick < to; tick += 60) {
        const res = await this.chunk(runId, tick, inputs.slice(tick, Math.min(tick + 60, to)));
        expect(res.statusCode, res.body).toBe(200);
        expect(ChunkResponse.parse(res.json()).lastTick).toBe(Math.min(tick + 60, to));
      }
    },
    async finish(runId: string, claim: { score: number; ticks: number; hash: number }) {
      const res = await post(`/runs/ranked/${runId}/finish`, claim);
      expect(res.statusCode, res.body).toBe(200);
      return FinishResponse.parse(res.json());
    },
    /** Start, upload every golden input and finish with `claim` (the recorded result by default). */
    async play(run: GoldenRun, claim = claimOf(run)) {
      const info = await this.start(run);
      await this.upload(info.runId, decodeInputs(run.inputs));
      return { info, finish: await this.finish(info.runId, claim) };
    },
  };
}
export type Player = Awaited<ReturnType<typeof player>>;

export const claimOf = (run: GoldenRun) => ({
  score: run.expected.score,
  ticks: run.expected.ticks,
  hash: run.expected.finalHash,
});

export function expectError(res: LightMyRequestResponse, status: number, code: ApiErrorCode) {
  expect(res.statusCode, res.body).toBe(status);
  expect(ErrorResponse.parse(res.json()).error).toBe(code);
}
