// GET /boards/:weekId and GET /results/:weekId/me against rows inserted directly.
import { TOP_N } from '../runs/boards';
import { describe, expect, it } from 'vitest';
import { BoardResponse, ResultsResponse } from '@one-job/shared';
import { createGuest } from '../auth/users';
import { friendships, practiceBests, rankedRuns, users } from '../db/schema';
import { eq } from 'drizzle-orm';
import { bearer, newGuest, useTestApp } from './helpers';
import { GOLDEN, expectError, player, seedTinyWeek } from './ranked-helpers';

const t = useTestApp();
const splits = GOLDEN.clean.expected.splits;

/** A user with a validated ranked run and/or a practice best for week 1. */
async function crew(name: string, ranked: [number, number] | null, practice?: [number, number]) {
  const u = await createGuest(t.db);
  await t.db.update(users).set({ displayName: name }).where(eq(users.id, u.id));
  if (ranked !== null) {
    const [score, ticks] = ranked;
    await t.db.insert(rankedRuns).values({
      userId: u.id,
      weekId: 1,
      entry: 0,
      seed: 1,
      status: 'validated',
      score,
      ticks,
      clean: true,
      caught: false,
      splits,
    });
  }
  if (practice !== undefined) {
    const [score, ticks] = practice;
    await t.db
      .insert(practiceBests)
      .values({ userId: u.id, weekId: 1, score, ticks, inputs: 'AA==' });
  }
  return u;
}

async function board(token: string, query: string) {
  const res = await t.app.inject({
    method: 'GET',
    url: `/boards/1?${query}`,
    headers: bearer(token),
  });
  expect(res.statusCode, res.body).toBe(200);
  return BoardResponse.parse(res.json());
}

describe('GET /boards/:weekId', () => {
  it('shows the top runs and 5 either side of the caller; equal runs share a rank', async () => {
    await seedTinyWeek(t);
    const caller = await newGuest(t.app);
    // 30 crews scoring 3000, 2900, … ; #3 and #4 tie exactly.
    for (let i = 0; i < 30; i++) {
      await crew(`Crew ${i}`, i === 3 ? [2800, 500] : [3000 - i * 100, 500]);
    }
    await t.db.insert(rankedRuns).values({
      userId: caller.user.id,
      weekId: 1,
      entry: 0,
      seed: 1,
      status: 'validated',
      score: 1050,
      ticks: 400,
      clean: true,
      caught: false,
      splits,
    });
    // Runs that are not validated never show.
    const pending = await createGuest(t.db);
    await t.db.insert(rankedRuns).values({
      userId: pending.id,
      weekId: 1,
      entry: 0,
      seed: 1,
      status: 'finished',
      claimedScore: 99_999,
    });

    const b = await board(caller.token, 'scope=global&around=me');
    expect(b.total).toBe(31);
    expect(b.top).toHaveLength(31); // under TOP_N: everyone
    expect(b.top.slice(0, 6).map((e) => e.rank)).toEqual([1, 2, 3, 3, 5, 6]);
    expect(b.top[0]).toMatchObject({ displayName: 'Crew 0', score: 3000, me: false, mask: null });
    // 3000 … 1100 is 20 crews above the caller.
    expect(b.me).toMatchObject({ rank: 21, score: 1050, me: true });
    expect(b.around.map((e) => e.rank)).toEqual([16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26]);

    const plain = await board(caller.token, 'scope=global');
    expect(plain.around).toEqual([]);
    expect(plain.me?.rank).toBe(21);
  });

  it('stops the top list at TOP_N (100) and still finds a caller below it', async () => {
    await seedTinyWeek(t);
    const caller = await newGuest(t.app);
    for (let i = 0; i < TOP_N + 5; i++) await crew(`Crew ${i}`, [100_000 - i, 500]);
    await t.db.insert(rankedRuns).values({
      userId: caller.user.id,
      weekId: 1,
      entry: 0,
      seed: 1,
      status: 'validated',
      score: 1,
      ticks: 400,
      clean: true,
      caught: false,
      splits,
    });
    const b = await board(caller.token, 'scope=global&around=me');
    expect(b.top).toHaveLength(TOP_N);
    expect(b.top.at(-1)?.rank).toBe(TOP_N);
    expect(b.me).toMatchObject({ rank: TOP_N + 6, me: true });
    expect(b.around.at(-1)?.me).toBe(true);
  });

  it('friends: you and your friends, practice by default, ranked on request', async () => {
    await seedTinyWeek(t);
    const me = await player(t, 'me@example.com');
    const friend = await crew('Friend', [500, 900], [800, 700]);
    await crew('Stranger', [900, 900], [900, 700]);
    await t.db.insert(friendships).values([
      { userId: me.user.id, friendId: friend.id },
      { userId: friend.id, friendId: me.user.id },
    ]);
    await t.db.insert(practiceBests).values({
      userId: me.user.id,
      weekId: 1,
      score: 600,
      ticks: 650,
      inputs: 'AA==',
    });

    const practice = await board(me.token, 'scope=friends');
    expect(practice).toMatchObject({ scope: 'friends', board: 'practice', total: 2 });
    expect(practice.top.map((e) => [e.displayName, e.rank, e.me])).toEqual([
      ['Friend', 1, false],
      [me.user.displayName, 2, true],
    ]);
    const ranked = await board(me.token, 'scope=friends&board=ranked');
    expect(ranked).toMatchObject({ board: 'ranked', total: 1, me: null });

    const everyone = await board(me.token, 'scope=practice');
    expect(everyone).toMatchObject({ scope: 'global', board: 'practice', total: 3 });
    expect(everyone.top[0]?.displayName).toBe('Stranger');
    expectError(await me.get('/boards/1?scope=practice&board=ranked'), 400, 'bad_request');
    expectError(await me.get('/boards/1?scope=city'), 400, 'bad_request');
  });

  it('is 404 for a week that has not started', async () => {
    await seedTinyWeek(t);
    const g = await newGuest(t.app);
    const res = await t.app.inject({ method: 'GET', url: '/boards/2', headers: bearer(g.token) });
    expectError(res, 404, 'not_found');
  });
});

describe('GET /results/:weekId/me', () => {
  it('gives your validated run, rank and the splits of the player above and #1', async () => {
    await seedTinyWeek(t);
    await crew('Top', [2000, 900]);
    await crew('Above', [1000, 800]);
    await crew('Tied', [700, 600]);
    await crew('Below', [100, 600]);
    const me = await player(t, 'res@example.com');
    await t.db.insert(rankedRuns).values({
      userId: me.user.id,
      weekId: 1,
      entry: 0,
      seed: 1,
      status: 'validated',
      claimedScore: 700,
      score: 700,
      ticks: 600,
      clean: false,
      caught: true,
      splits,
    });

    const r = ResultsResponse.parse((await me.get('/results/1/me')).json());
    expect(r).toMatchObject({ weekId: 1, status: 'validated', final: false, claimedScore: 700 });
    expect(r.result).toMatchObject({ score: 700, rank: 3, of: 5, clean: false, caught: true });
    expect(r.above).toMatchObject({ displayName: 'Above', rank: 2, score: 1000, splits });
    expect(r.top).toMatchObject({ displayName: 'Top', rank: 1, score: 2000 });
  });

  it('is 404 without a shot and 403 for guests', async () => {
    await seedTinyWeek(t);
    const me = await player(t, 'none@example.com');
    expectError(await me.get('/results/1/me'), 404, 'not_found');
    expectError(await me.get('/results/99/me'), 404, 'not_found');
    const g = await newGuest(t.app);
    const res = await t.app.inject({
      method: 'GET',
      url: '/results/1/me',
      headers: bearer(g.token),
    });
    expectError(res, 403, 'forbidden');
  });
});
