// POST /runs/dry: practice bests, the light re-simulation check, and the served building.
import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { DryRunResponse, type DryRunRequest } from '@one-job/shared';
import { practiceBests } from '../db/schema';
import { createGuest } from '../auth/users';
import { bearer, newGuest, useTestApp } from './helpers';
import { GOLDEN, expectError, seedTinyWeek } from './ranked-helpers';
import { at } from './weeks-helpers';

const t = useTestApp();

/** The golden clean escape as a dry run on the fully open building. */
const clean: DryRunRequest = {
  weekId: 1,
  entry: GOLDEN.clean.opts.entry,
  seed: GOLDEN.clean.opts.seed,
  unlockedFloors: 2,
  getawayOpen: true,
  score: GOLDEN.clean.expected.score,
  ticks: GOLDEN.clean.expected.ticks,
  inputs: GOLDEN.clean.inputs,
};

async function guest() {
  const g = await newGuest(t.app);
  const post = (body: DryRunRequest) =>
    t.app.inject({ method: 'POST', url: '/runs/dry', headers: bearer(g.token), payload: body });
  const ok = async (body: DryRunRequest) => {
    const res = await post(body);
    expect(res.statusCode, res.body).toBe(200);
    return DryRunResponse.parse(res.json());
  };
  const best = async () =>
    (
      await t.db
        .select()
        .from(practiceBests)
        .where(and(eq(practiceBests.userId, g.user.id), eq(practiceBests.weekId, 1)))
    )[0];
  return { ...g, post, ok, best };
}

describe('POST /runs/dry', () => {
  it('re-simulates a run that tops the board and keeps the best', async () => {
    await seedTinyWeek(t);
    const g = await guest();
    expect(await g.ok(clean)).toEqual({
      improved: true,
      verified: true,
      best: { score: 300, ticks: 393 },
      rank: 1,
      lootEarned: 20,
    });
    expect(await g.best()).toMatchObject({ score: 300, ticks: 393, inputs: clean.inputs });

    // Worse, or equal and slower: no change.
    const drill = GOLDEN.drill;
    const worse = {
      ...clean,
      entry: drill.opts.entry,
      seed: drill.opts.seed,
      inputs: drill.inputs,
      score: drill.expected.score,
      ticks: drill.expected.ticks,
    };
    expect(await g.ok(worse)).toMatchObject({ improved: false, best: { score: 300 } });
    expect(await g.ok(clean)).toMatchObject({ improved: false });
  });

  it('refuses a false claim that would top the board', async () => {
    await seedTinyWeek(t);
    const g = await guest();
    const res = await g.post({ ...clean, score: 5000 });
    expectError(res, 422, 'claim_mismatch');
    expect(await g.best()).toBeUndefined();
  });

  it('takes a lower claim without re-simulating it (the light check)', async () => {
    await seedTinyWeek(t);
    const leader = await createGuest(t.db);
    await t.db.insert(practiceBests).values({
      userId: leader.id,
      weekId: 1,
      score: 9000,
      ticks: 100,
      inputs: 'AA==',
    });
    const g = await guest();
    expect(await g.ok({ ...clean, score: 4000 })).toMatchObject({
      improved: true,
      verified: false,
      rank: 2,
    });
  });

  it('replays against the building as it was served that day', async () => {
    // Monday: floor 0 only and no getaway, so the clean escape cannot end.
    await seedTinyWeek(t, at(0, 12));
    const g = await guest();
    expectError(await g.post(clean), 400, 'bad_request'); // floor 1 is not open
    expectError(await g.post({ ...clean, unlockedFloors: 1 }), 400, 'bad_request'); // no getaway
    const monday = { ...clean, unlockedFloors: 1, getawayOpen: false };
    const res = await g.post(monday);
    expectError(res, 422, 'claim_mismatch');
    expect(res.json()).toMatchObject({ message: expect.stringMatching(/did not end/) });

    // On Friday, a run fetched before Thursday still replays on that building (no exits)...
    t.clock.now = at(4, 1);
    expectError(await g.post({ ...clean, getawayOpen: false }), 422, 'claim_mismatch');
    // ...and the same inputs on Friday's building escape.
    expect((await g.ok(clean)).verified).toBe(true);
  });

  it('refuses runs for a week that is over or not started, and bad inputs', async () => {
    await seedTinyWeek(t, at(7, 1));
    const g = await guest();
    expectError(await g.post(clean), 409, 'week_closed');
    expectError(await g.post({ ...clean, weekId: 3 }), 409, 'week_closed');
    expectError(await g.post({ ...clean, weekId: 2, inputs: 'AAAA' }), 400, 'bad_request');
    expectError(await g.post({ ...clean, weekId: 2, entry: 5 }), 400, 'bad_request');
  });
});
