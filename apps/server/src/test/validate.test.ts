// jobs/validate.ts and the rotation steps T16 added: void abandoned shots after the window,
// validate finished ones, then rank the week.
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { ResultsResponse } from '@one-job/shared';
import { decodeInputs } from '@one-job/sim';
import { rankedRuns, weeks } from '../db/schema';
import { createValidator, validateNext } from '../jobs/validate';
import { reviewRuns } from '../runs/review';
import { createBuildingCache } from '../weeks/building-cache';
import { useTestApp } from './helpers';
import { GOLDEN, claimOf, nextSeed, player, seedTinyWeek } from './ranked-helpers';
import { at, testRotation, type LogLine } from './weeks-helpers';

/** Finishing a run does not validate it here: the tests drive the validator themselves. */
const t = useTestApp({
  overrides: {
    randomSeed: nextSeed,
    validator: { kick() {}, drain: async () => [], idle: async () => {} },
  },
});

const status = async (id: string) =>
  (await t.db.select().from(rankedRuns).where(eq(rankedRuns.id, id)))[0]?.status;

function validator(logs: LogLine[] = []) {
  const line = (level: LogLine['level']) => (obj: object, msg?: string) => {
    logs.push({ level, msg, obj });
  };
  return createValidator({
    db: t.db,
    buildings: createBuildingCache(t.db),
    now: () => t.clock.now,
    log: { info: line('info'), warn: line('warn'), error: line('error') },
  });
}

describe('validation job', () => {
  it('validates every finished run once, oldest first, and logs rejections for review', async () => {
    await seedTinyWeek(t);
    const a = await player(t, 'a@example.com');
    const b = await player(t, 'b@example.com');
    const c = await player(t, 'c@example.com');
    const ra = (await a.play(GOLDEN.dial)).info.runId;
    t.clock.now += 1000;
    const rb = (await b.play(GOLDEN.drill, { ...claimOf(GOLDEN.drill), hash: 1 })).info.runId;
    t.clock.now += 1000;
    const rc = (await c.start(GOLDEN.clean)).runId; // still started: not validated

    const logs: LogLine[] = [];
    const v = validator(logs);
    expect(await v.drain()).toEqual([
      { runId: ra, status: 'validated' },
      {
        runId: rb,
        status: 'rejected',
        reason: `hash ${GOLDEN.drill.expected.finalHash} ≠ claimed 1`,
      },
    ]);
    expect(await v.drain()).toEqual([]);
    expect([await status(ra), await status(rb), await status(rc)]).toEqual([
      'validated',
      'rejected',
      'started',
    ]);
    const warn = logs.find((l) => l.level === 'warn');
    expect(warn?.msg).toMatch(/manual review/);
    expect(warn?.obj).toMatchObject({ runId: rb, building: 'tiny@1', claim: { hash: 1 } });
  });

  it('never validates a run twice when workers race', async () => {
    await seedTinyWeek(t);
    for (const email of ['r1@example.com', 'r2@example.com', 'r3@example.com']) {
      await (await player(t, email)).play(GOLDEN.clean);
    }
    const deps = {
      db: t.db,
      buildings: createBuildingCache(t.db),
      now: () => t.clock.now,
      log: { info() {}, warn() {}, error() {} },
    };
    const outcomes = await Promise.all([1, 2, 3, 4, 5].map(() => validateNext(deps)));
    const done = outcomes.filter((o) => o !== null);
    expect(new Set(done.map((o) => o.runId)).size).toBe(done.length);
    await validator().drain();
    const rows = await t.db.select().from(rankedRuns);
    expect(rows.map((r) => r.status)).toEqual(['validated', 'validated', 'validated']);
  });

  it('leaves the run finished when its building cannot be loaded', async () => {
    await seedTinyWeek(t);
    const { info } = await (await player(t, 'x@example.com')).play(GOLDEN.clean);
    const v = createValidator({
      db: t.db,
      buildings: { get: () => Promise.reject(new Error('database is down')) },
      now: () => t.clock.now,
      log: { info() {}, warn() {}, error() {} },
    });
    await expect(v.drain()).rejects.toThrow('database is down');
    expect(await status(info.runId)).toBe('finished');
  });
});

describe('reviewRuns (tools/replay-check.ts)', () => {
  it('re-checks runs by id or every rejected run, without changing them', async () => {
    await seedTinyWeek(t);
    const good = (await (await player(t, 'g@example.com')).play(GOLDEN.clean)).info.runId;
    const bad = (
      await (
        await player(t, 'b@example.com')
      ).play(GOLDEN.dial, { ...claimOf(GOLDEN.dial), ticks: 5 })
    ).info.runId;
    const open = (await (await player(t, 'o@example.com')).start(GOLDEN.clean)).runId;
    await validator().drain();
    const buildings = createBuildingCache(t.db);

    const missing = '00000000-0000-4000-8000-000000000000';
    const byId = await reviewRuns(t.db, buildings, { ids: [good, open, missing] });
    expect(byId.missing).toEqual([missing]);
    const verdicts = Object.fromEntries(byId.checked.map((c) => [c.run.id, c]));
    expect(verdicts[good]?.verdict.ok).toBe(true);
    expect(verdicts[good]?.run).toMatchObject({
      building: 'tiny@1',
      status: 'validated',
      claim: claimOf(GOLDEN.clean),
    });
    expect(verdicts[open]?.run.claim).toBeNull();
    expect(verdicts[open]?.verdict.ok).toBe(false);

    const rejected = await reviewRuns(t.db, buildings, { rejected: true, week: 1 });
    expect(rejected.checked.map((c) => c.run.id)).toEqual([bad]);
    expect(rejected.checked[0]?.verdict).toMatchObject({
      ok: false,
      reason: 'ticks 632 ≠ claimed 5',
    });
    expect((await reviewRuns(t.db, buildings, { rejected: true, week: 2 })).checked).toEqual([]);
    expect(await status(bad)).toBe('rejected');
  });
});

describe('rotation after the ranked window', () => {
  it('voids abandoned shots, validates the rest and ranks the week', async () => {
    await seedTinyWeek(t);
    const done = await player(t, 'done@example.com');
    const quit = await player(t, 'quit@example.com');
    const late = await player(t, 'late@example.com');
    const ghost = await player(t, 'ghost@example.com');

    const doneRun = (await done.play(GOLDEN.dial)).info.runId;
    const quitRun = (await quit.start(GOLDEN.clean)).runId;
    await quit.upload(quitRun, decodeInputs(GOLDEN.clean.inputs), 0, 120);
    const ghostRun = (await ghost.start(GOLDEN.clean)).runId; // no chunk at all

    // A shot started in the last minute of Sunday is still being played after the close.
    t.clock.now = at(6, 23, 59);
    const lateRun = (await late.start(GOLDEN.clean)).runId;
    t.clock.now = at(7, 0, 10);
    await late.upload(lateRun, decodeInputs(GOLDEN.clean.inputs), 0, 120);

    const withValidator = testRotationWith(validator());

    let report = await withValidator.run();
    expect(report.closed).toEqual([1]);
    expect(report.voided.sort()).toEqual([ghostRun, quitRun].sort());
    expect(report.ranked).toEqual([]); // the late shot is still in play
    expect(await status(doneRun)).toBe('validated');

    // 30 minutes after its last chunk the late shot is abandoned too, and the week is ranked.
    t.clock.now = at(7, 0, 40);
    report = await withValidator.run();
    expect(report.voided).toEqual([lateRun]);
    expect(report.ranked).toEqual([1]);
    expect((await t.db.select().from(weeks).where(eq(weeks.id, 1)))[0]?.status).toBe('ranked');

    const results = ResultsResponse.parse((await done.get('/results/1/me')).json());
    expect(results).toMatchObject({ final: true, result: { rank: 1, of: 1 } });
    // Voided shots stay spent.
    expect((await quit.post('/runs/ranked/start', { entry: 0 })).statusCode).toBe(409);
  });

  it('ranks a closed week once its last finished run is validated', async () => {
    await seedTinyWeek(t);
    const p = await player(t, 'p@example.com');
    const runId = (await p.play(GOLDEN.clean)).info.runId;
    t.clock.now = at(7, 1);
    // Without a validator the rotation cannot rank a week with a finished run.
    expect((await testRotation(t).rotation.run()).ranked).toEqual([]);
    const report = await testRotationWith(validator()).run();
    expect(report.ranked).toEqual([1]);
    expect(await status(runId)).toBe('validated');
  });
});

function testRotationWith(v: ReturnType<typeof validator>) {
  return testRotation(t, undefined, v).rotation;
}
