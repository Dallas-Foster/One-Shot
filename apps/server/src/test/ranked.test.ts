// T16 end-to-end: start, upload chunks from a golden fixture, resume, finish, validate, rank;
// a tampered claim is rejected; a second start the same week fails.
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { ActiveRunResponse, BoardResponse, ResultsResponse } from '@one-job/shared';
import { decodeInputs } from '@one-job/sim';
import { rankedRuns } from '../db/schema';
import { newGuest, bearer, useTestApp } from './helpers';
import {
  FRIDAY,
  GOLDEN,
  claimOf,
  expectError,
  nextSeed,
  player,
  seedTinyWeek,
} from './ranked-helpers';
import { at } from './weeks-helpers';

const t = useTestApp({ overrides: { randomSeed: nextSeed } });

const runRow = async (id: string) =>
  (await t.db.select().from(rankedRuns).where(eq(rankedRuns.id, id)))[0];

describe('a ranked shot, end to end', () => {
  it('starts, uploads, resumes after a crash, finishes, validates and ranks', async () => {
    await seedTinyWeek(t);
    const p = await player(t, 'ace@example.com');
    const run = GOLDEN.dial;
    const inputs = decodeInputs(run.inputs);

    const info = await p.start(run);
    expect(info).toMatchObject({
      weekId: 1,
      entry: 1,
      seed: run.opts.seed,
      unlockedFloors: 2,
      buildingId: 'tiny',
      buildingVersion: 1,
    });

    // Half the run, then the tab dies. On reload the server hands back every stored input.
    const half = 300;
    await p.upload(info.runId, inputs, 0, half);
    const active = ActiveRunResponse.parse((await p.get('/runs/ranked/active')).json());
    expect(active.run).toMatchObject({ runId: info.runId, seed: run.opts.seed, lastTick: half });
    expect(decodeInputs(active.run?.inputs ?? '')).toEqual(inputs.slice(0, half));

    // The client replays them, carries on from lastTick and finishes.
    await p.upload(info.runId, inputs, half);
    const finish = await p.finish(info.runId, claimOf(run));
    expect(finish).toEqual({ runId: info.runId, status: 'finished', provisionalRank: 1, crews: 1 });
    expect(ActiveRunResponse.parse((await p.get('/runs/ranked/active')).json()).run).toBeNull();

    // Finishing kicked the validator; wait for it.
    await t.ctx.validator.idle();
    const row = await runRow(info.runId);
    expect(row).toMatchObject({
      status: 'validated',
      inputs: run.inputs,
      lastTick: inputs.length,
      score: run.expected.score,
      ticks: run.expected.ticks,
      clean: run.expected.clean,
      caught: run.expected.caught,
      splits: run.expected.splits,
    });

    const board = BoardResponse.parse((await p.get('/boards/1?scope=global&around=me')).json());
    expect(board).toMatchObject({ scope: 'global', board: 'ranked', total: 1 });
    expect(board.top).toEqual([expect.objectContaining({ rank: 1, score: 1_414_720, me: true })]);
    expect(board.me?.rank).toBe(1);

    const results = ResultsResponse.parse((await p.get('/results/1/me')).json());
    expect(results).toMatchObject({ status: 'validated', final: false, claimedScore: 1_414_720 });
    expect(results.result).toMatchObject({ score: 1_414_720, rank: 1, of: 1, clean: true });
    expect(results.result?.splits).toEqual(run.expected.splits);
    expect(results.above).toBeNull();
    expect(results.top).toBeNull();
  });

  it('rejects a tampered claim and keeps it off the board', async () => {
    await seedTinyWeek(t);
    const honest = await player(t, 'honest@example.com');
    const cheat = await player(t, 'cheat@example.com');
    await honest.play(GOLDEN.clean);
    const claim = { ...claimOf(GOLDEN.clean), score: 9_999 };
    const { info } = await cheat.play(GOLDEN.clean, claim);
    await t.ctx.validator.idle();

    expect((await runRow(info.runId))?.status).toBe('rejected');
    expect((await runRow(info.runId))?.score).toBeNull();
    const board = BoardResponse.parse((await cheat.get('/boards/1?around=me')).json());
    expect(board.total).toBe(1);
    expect(board.me).toBeNull();
    const results = ResultsResponse.parse((await cheat.get('/results/1/me')).json());
    expect(results).toMatchObject({ status: 'rejected', claimedScore: 9_999, result: null });
  });

  it('rejects a matching claim on altered inputs, and a run that never ended', async () => {
    await seedTinyWeek(t);
    const a = await player(t, 'a@example.com');
    const b = await player(t, 'b@example.com');
    const inputs = decodeInputs(GOLDEN.clean.inputs);

    const altered = await a.start(GOLDEN.clean);
    // Stand still for one second the recording spent moving.
    const tampered = inputs.map((v, i) => (i >= 30 && i < 60 ? 0 : v));
    expect(tampered).not.toEqual(inputs);
    await a.upload(altered.runId, tampered);
    await a.finish(altered.runId, claimOf(GOLDEN.clean));

    const short = await b.start(GOLDEN.clean);
    await b.upload(short.runId, inputs, 0, 200);
    const replayed = { score: 0, ticks: 200, hash: 0 };
    await b.finish(short.runId, replayed);

    await t.ctx.validator.idle();
    expect((await runRow(altered.runId))?.status).toBe('rejected');
    expect((await runRow(short.runId))?.status).toBe('rejected');
  });

  it('allows one shot per player per week', async () => {
    await seedTinyWeek(t);
    const p = await player(t, 'once@example.com');
    await p.start(GOLDEN.clean);
    expectError(await p.post('/runs/ranked/start', { entry: 0 }), 409, 'shot_taken');
    // Still refused after the first run is over.
    t.clock.now = at(5, 9);
    expectError(await p.post('/runs/ranked/start', { entry: 1 }), 409, 'shot_taken');
    expect(await t.db.select().from(rankedRuns)).toHaveLength(1);
  });

  it('opens the shot Friday 00:00 to Sunday 23:59:59 only', async () => {
    await seedTinyWeek(t, at(3, 23, 59, 59));
    const p = await player(t, 'early@example.com');
    expectError(await p.post('/runs/ranked/start', { entry: 0 }), 409, 'ranked_closed');
    t.clock.now = at(7);
    expectError(await p.post('/runs/ranked/start', { entry: 0 }), 409, 'ranked_closed');
    t.clock.now = at(6, 23, 59, 58);
    expect((await p.post('/runs/ranked/start', { entry: 0 })).statusCode).toBe(200);
  });

  it('needs a signed-in account and a real entry', async () => {
    await seedTinyWeek(t);
    const guest = await newGuest(t.app);
    const res = await t.app.inject({
      method: 'POST',
      url: '/runs/ranked/start',
      headers: bearer(guest.token),
      payload: { entry: 0 },
    });
    expectError(res, 403, 'forbidden');
    expectError(
      await t.app.inject({ method: 'POST', url: '/runs/ranked/start', payload: { entry: 0 } }),
      401,
      'unauthorized',
    );
    const p = await player(t, 'lost@example.com');
    expectError(await p.post('/runs/ranked/start', { entry: 2 }), 400, 'bad_request');
    // A refused start does not spend the shot.
    expect(await t.db.select().from(rankedRuns)).toHaveLength(0);
  });

  it('gives each run its own server seed', async () => {
    await seedTinyWeek(t);
    await t.rebuild({ overrides: {} }); // the real seed source
    const a = await player(t, 'seed-a@example.com');
    const b = await player(t, 'seed-b@example.com');
    const start = async (p: typeof a) => (await p.post('/runs/ranked/start', { entry: 0 })).json();
    const [sa, sb] = [(await start(a)) as { seed: number }, (await start(b)) as { seed: number }];
    for (const s of [sa.seed, sb.seed]) {
      expect(Number.isInteger(s) && s >= 1 && s <= 0xffff_ffff).toBe(true);
    }
    expect(sa.seed).not.toBe(sb.seed);
  });
});

describe('chunks and finish', () => {
  it('appends in order and refuses gaps, overlaps and other players', async () => {
    await seedTinyWeek(t);
    const p = await player(t, 'chunks@example.com');
    const other = await player(t, 'other@example.com');
    const inputs = decodeInputs(GOLDEN.clean.inputs);
    const { runId } = await p.start(GOLDEN.clean);

    expectError(await p.chunk(runId, 60, inputs.slice(60, 120)), 409, 'out_of_order'); // gap
    await p.upload(runId, inputs, 0, 120);
    expectError(await p.chunk(runId, 60, inputs.slice(60, 120)), 409, 'out_of_order'); // overlap
    expectError(await p.chunk(runId, 119, inputs.slice(119, 180)), 409, 'out_of_order');
    expectError(await other.chunk(runId, 120, inputs.slice(120, 180)), 404, 'not_found');
    expectError(
      await p.post(`/runs/ranked/${runId}/chunk`, { fromTick: 120, inputs: 'AAAA' }),
      400,
      'bad_request',
    );
    expect((await runRow(runId))?.lastTick).toBe(120);
    expect((await runRow(runId))?.lastChunkAt?.getTime()).toBe(FRIDAY);
  });

  it('refuses a claim past the stored inputs and chunks after the finish', async () => {
    await seedTinyWeek(t);
    const p = await player(t, 'finish@example.com');
    const inputs = decodeInputs(GOLDEN.clean.inputs);
    const { runId } = await p.start(GOLDEN.clean);
    await p.upload(runId, inputs, 0, 300);
    const early = await p.post(`/runs/ranked/${runId}/finish`, claimOf(GOLDEN.clean));
    expectError(early, 409, 'inputs_incomplete');

    await p.upload(runId, inputs, 300);
    const first = await p.finish(runId, claimOf(GOLDEN.clean));
    // An offline retry of the same finish answers again; a different claim does not.
    const again = await p.finish(runId, claimOf(GOLDEN.clean));
    expect(again.runId).toBe(first.runId);
    const changed = { ...claimOf(GOLDEN.clean), score: 1 };
    expectError(await p.post(`/runs/ranked/${runId}/finish`, changed), 409, 'run_not_active');
    expectError(await p.chunk(runId, inputs.length, [0]), 409, 'run_not_active');
  });
});
