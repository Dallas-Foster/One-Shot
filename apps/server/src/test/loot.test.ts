// Earning Loot: dry runs (first 10 per UTC day), the shot, the clean-getaway bonus, rewarded ads
// (3 per UTC day), and the caps surviving a guest signing in.
import { describe, expect, it } from 'vitest';
import { LOOT, RewardClaimResponse, type DryRunRequest } from '@one-job/shared';
import { bearer, lastMagicToken, newGuest, newMember, session, useTestApp } from './helpers';
import { GOLDEN, expectError, nextSeed, player, seedTinyWeek } from './ranked-helpers';
import { lootOf, postAs } from './shop-helpers';

const t = useTestApp({ overrides: { randomSeed: nextSeed } });
const DAY = 86_400_000;

/** A dry run the server accepts without re-simulating (a better practice best already exists). */
const dry = (score: number): DryRunRequest => ({
  weekId: 1,
  entry: GOLDEN.clean.opts.entry,
  seed: GOLDEN.clean.opts.seed,
  unlockedFloors: 2,
  getawayOpen: true,
  score,
  ticks: GOLDEN.clean.expected.ticks,
  inputs: GOLDEN.clean.inputs,
});

describe('POST /rewards/claim', () => {
  it('grants +100 Loot three times a UTC day and refuses the fourth', async () => {
    const g = await newGuest(t.app);
    const claim = () => postAs(t, g.token, '/rewards/claim', { placement: 'loot' });
    const remaining: number[] = [];
    for (let i = 0; i < 3; i++) {
      const res = await claim();
      expect(res.statusCode, res.body).toBe(200);
      const body = RewardClaimResponse.parse(res.json());
      expect(body.granted).toBe(LOOT.reward);
      remaining.push(body.remaining);
    }
    expect(remaining).toEqual([2, 1, 0]);
    expectError(await claim(), 409, 'reward_limit');
    expect(await lootOf(t, g.user.id)).toBe(300);

    // A new UTC day resets the cap.
    t.clock.now += DAY;
    expect((await claim()).statusCode).toBe(200);
    expect(await lootOf(t, g.user.id)).toBe(400);
  });

  it('holds the cap under concurrent claims', async () => {
    const g = await newGuest(t.app);
    const results = await Promise.all(
      Array.from({ length: 6 }, () => postAs(t, g.token, '/rewards/claim', { placement: 'loot' })),
    );
    expect(results.filter((r) => r.statusCode === 200)).toHaveLength(3);
    expect(await lootOf(t, g.user.id)).toBe(300);
  });

  it('keeps the day’s count when a guest signs in', async () => {
    const g = await newGuest(t.app, '10.1.1.1');
    for (let i = 0; i < 2; i++) await postAs(t, g.token, '/rewards/claim', { placement: 'loot' });
    await t.app.inject({
      method: 'POST',
      url: '/auth/magic/start',
      payload: { email: 'merge@example.com' },
      remoteAddress: '10.1.1.2',
    });
    const s = session(
      await t.app.inject({
        method: 'POST',
        url: '/auth/magic/verify',
        headers: bearer(g.token),
        payload: { token: lastMagicToken(t.mail) },
        remoteAddress: '10.1.1.2',
      }),
    );
    expect(s.user.loot).toBe(200);
    expect((await postAs(t, s.token, '/rewards/claim', { placement: 'loot' })).statusCode).toBe(
      200,
    );
    expectError(
      await postAs(t, s.token, '/rewards/claim', { placement: 'loot' }),
      409,
      'reward_limit',
    );
  });

  it('refuses an unknown placement', async () => {
    const g = await newGuest(t.app);
    expectError(
      await postAs(t, g.token, '/rewards/claim', { placement: 'scout_cam' }),
      400,
      'bad_request',
    );
  });
});

describe('Loot from runs', () => {
  it('pays 20 for each of the first 10 dry runs a UTC day', async () => {
    await seedTinyWeek(t);
    const g = await newGuest(t.app);
    const earned: number[] = [];
    // The first run sets a practice best; the rest are lower and taken on trust.
    for (let i = 0; i < 12; i++) {
      const res = await postAs(
        t,
        g.token,
        '/runs/dry',
        dry(i === 0 ? GOLDEN.clean.expected.score : 100),
      );
      expect(res.statusCode, res.body).toBe(200);
      earned.push((res.json() as { lootEarned: number }).lootEarned);
    }
    expect(earned).toEqual([...Array<number>(10).fill(20), 0, 0]);
    expect(await lootOf(t, g.user.id)).toBe(200);

    t.clock.now += DAY; // Saturday: a fresh allowance
    const res = await postAs(t, g.token, '/runs/dry', dry(100));
    expect((res.json() as { lootEarned: number }).lootEarned).toBe(20);
  });

  it('pays nothing for a refused dry run', async () => {
    await seedTinyWeek(t);
    const g = await newGuest(t.app);
    expectError(await postAs(t, g.token, '/runs/dry', dry(5000)), 422, 'claim_mismatch');
    expect(await lootOf(t, g.user.id)).toBe(0);
  });

  it('pays 300 for taking the shot and 200 more for a clean getaway once validated', async () => {
    await seedTinyWeek(t);
    const cleanRun = await player(t, 'clean@example.com');
    const caught = await player(t, 'caught@example.com');
    await cleanRun.play(GOLDEN.clean);
    await caught.play(GOLDEN.drill); // caught, not clean
    // Finishing kicks the validator; wait for it to be done.
    await t.ctx.validator.drain();
    expect(await lootOf(t, cleanRun.user.id)).toBe(LOOT.shot + LOOT.cleanGetaway);
    expect(await lootOf(t, caught.user.id)).toBe(LOOT.shot);
  });

  it('does not pay for a refused second shot', async () => {
    await seedTinyWeek(t);
    const p = await newMember(t, 'twice@example.com');
    const start = () => postAs(t, p.token, '/runs/ranked/start', { entry: 0 });
    expect((await start()).statusCode).toBe(200);
    expectError(await start(), 409, 'shot_taken');
    expect(await lootOf(t, p.user.id)).toBe(LOOT.shot);
  });
});
