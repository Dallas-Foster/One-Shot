import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { BuildingResponse, ErrorResponse, WeekCurrentResponse } from '@one-job/shared';
import { rankedRuns, weeks } from '../db/schema';
import { seedWeeks } from '../weeks/seed';
import { bearer, newGuest, useTestApp } from './helpers';
import { BUILDING_001, MON, at, testRotation } from './weeks-helpers';

const t = useTestApp();

async function setup(now = at(-1, 23)) {
  t.clock.now = now;
  await seedWeeks(t.db, [BUILDING_001], now, { firstStart: MON });
  const { token, user } = await newGuest(t.app);
  const job = testRotation(t);
  const get = (url: string) => t.app.inject({ method: 'GET', url, headers: bearer(token) });
  const current = async () => {
    const res = await get('/week/current');
    expect(res.statusCode, res.body).toBe(200);
    return WeekCurrentResponse.parse(res.json());
  };
  const building = async (weekId: number) => {
    const res = await get(`/building/${weekId}`);
    expect(res.statusCode, res.body).toBe(200);
    return BuildingResponse.parse(res.json());
  };
  return { job, get, current, building, userId: user.id };
}

const status = async (id: number) =>
  (await t.db.select().from(weeks).where(eq(weeks.id, id)))[0]?.status;

describe('a week, Monday to Monday, on a fake clock', () => {
  it('unlocks floors Mon/Tue/Wed, the getaway Thu and the ranked window Fri–Sun', async () => {
    const s = await setup();

    // Sunday night before launch: nothing is running yet.
    expect((await s.job.rotation.run()).opened).toEqual([]);
    expect((await s.get('/week/current')).statusCode).toBe(404);
    expect((await s.get('/building/1')).statusCode).toBe(404);

    // Monday 00:00: floor 0 only. The clock decides even before the job flips the status.
    t.clock.now = at(0);
    let week = await s.current();
    expect(week).toMatchObject({ week: 1, status: 'scheduled', unlockedFloors: 1 });
    expect((await s.job.rotation.run()).opened).toEqual([1]);
    week = await s.current();
    expect(week).toMatchObject({
      week: 1,
      buildingId: 'building-001',
      buildingVersion: 1,
      buildingName: BUILDING_001.name,
      status: 'open',
      unlockedFloors: 1,
      getawayOpen: false,
      rankedOpen: false,
      startsAt: '2026-11-30T00:00:00.000Z',
      rankedOpensAt: '2026-12-04T00:00:00.000Z',
      rankedClosesAt: '2026-12-06T23:59:59.000Z',
      endsAt: '2026-12-07T00:00:00.000Z',
      getawayOpensAt: '2026-12-03T00:00:00.000Z',
      serverTime: '2026-11-30T00:00:00.000Z',
      crews: 0,
      topTake: null,
    });
    expect(week.floorOpensAt).toEqual([
      '2026-11-30T00:00:00.000Z',
      '2026-12-01T00:00:00.000Z',
      '2026-12-02T00:00:00.000Z',
    ]);
    let b = await s.building(1);
    expect(b.unlockedFloors).toBe(1);
    expect(b.building.guards.every((g) => g.floor === 0)).toBe(true);
    expect(b.building.vault.code).toEqual([0, 0, 0]);
    expect(b.building.exits).toEqual([]);

    // Monday 23:59:59.999 → Tuesday 00:00: floor 1 opens.
    t.clock.now = at(0, 23, 59, 59, 999);
    expect((await s.building(1)).unlockedFloors).toBe(1);
    t.clock.now = at(1);
    b = await s.building(1);
    expect(b.unlockedFloors).toBe(2);
    expect(b.building.keycards).toEqual(BUILDING_001.keycards);
    expect(b.building.vault.code).toEqual([0, 0, 0]);

    // Wednesday: the vault floor.
    t.clock.now = at(2);
    b = await s.building(1);
    expect(b.unlockedFloors).toBe(3);
    expect(b.building.vault).toEqual(BUILDING_001.vault);
    expect(b.getawayOpen).toBe(false);
    expect(b.building.exits).toEqual([]);

    // Thursday: getaway routes.
    t.clock.now = at(3);
    b = await s.building(1);
    expect(b.getawayOpen).toBe(true);
    expect(b.building).toEqual(BUILDING_001);
    expect((await s.current()).rankedOpen).toBe(false);

    // Friday 00:00 to Sunday 23:59:58: ranked window open; the job changes nothing.
    t.clock.now = at(3, 23, 59, 59, 999);
    expect((await s.current()).rankedOpen).toBe(false);
    for (const time of [at(4), at(5, 12), at(6, 23, 59, 58, 999)]) {
      t.clock.now = time;
      expect((await s.current()).rankedOpen).toBe(true);
      const report = await s.job.rotation.run();
      expect([...report.opened, ...report.closed, ...report.scheduled]).toEqual([]);
      expect(await status(1)).toBe('open');
    }

    // Sunday 23:59:59: closed; with no runs to validate it is ranked straight away.
    t.clock.now = at(6, 23, 59, 59);
    expect((await s.current()).rankedOpen).toBe(false);
    const close = await s.job.rotation.run();
    expect(close).toMatchObject({ closed: [1], ranked: [1] });
    expect((await s.current()).status).toBe('ranked');

    // Next Monday: week 2 opens and a fifth week is scheduled to keep four ahead.
    t.clock.now = at(7);
    const next = await s.job.rotation.run();
    expect(next).toMatchObject({ opened: [2], scheduled: [5], closed: [], ranked: [] });
    expect(await s.current()).toMatchObject({ week: 2, status: 'open', unlockedFloors: 1 });
    // A finished week serves the whole building.
    expect((await s.building(1)).building).toEqual(BUILDING_001);
    expect((await s.building(2)).unlockedFloors).toBe(1);
    expect((await s.get('/building/3')).statusCode).toBe(404);

    // Idempotent: running again at the same moment does nothing.
    const again = await s.job.rotation.run();
    expect([...again.opened, ...again.closed, ...again.ranked, ...again.scheduled]).toEqual([]);
  });

  it('waits for every ranked run to settle before ranking a closed week', async () => {
    const s = await setup(at(0));
    await s.job.rotation.run();
    const other = await newGuest(t.app, '10.0.0.2');
    await t.db.insert(rankedRuns).values([
      { userId: s.userId, weekId: 1, entry: 0, seed: 1, status: 'validated', score: 1200 },
      { userId: other.user.id, weekId: 1, entry: 1, seed: 2, status: 'finished' },
    ]);
    expect(await s.current()).toMatchObject({ crews: 2, topTake: 1200 });

    t.clock.now = at(6, 23, 59, 59);
    expect(await s.job.rotation.run()).toMatchObject({ closed: [1], ranked: [] });
    expect(await status(1)).toBe('closed');
    expect(await s.job.rotation.run()).toMatchObject({ closed: [], ranked: [] });

    await t.db
      .update(rankedRuns)
      .set({ status: 'rejected' })
      .where(eq(rankedRuns.userId, other.user.id));
    expect(await s.job.rotation.run()).toMatchObject({ ranked: [1] });
    expect(await status(1)).toBe('ranked');
  });

  it('does not count voided runs as crews', async () => {
    const s = await setup(at(4));
    await s.job.rotation.run();
    await t.db
      .insert(rankedRuns)
      .values({ userId: s.userId, weekId: 1, entry: 0, seed: 1, status: 'voided' });
    expect(await s.current()).toMatchObject({ crews: 0, topTake: null, rankedOpen: true });
  });

  it('catches up after an outage without scheduling weeks in the past', async () => {
    const s = await setup(at(0));
    expect(await s.job.rotation.run()).toMatchObject({ opened: [1] });

    // Down until Thursday of week 3.
    t.clock.now = at(17, 9);
    expect(await s.job.rotation.run()).toMatchObject({
      scheduled: [5, 6],
      opened: [3],
      closed: [1, 2],
      ranked: [1, 2],
    });
    // Down for ten weeks: the schedule restarts at this week, numbers carry on.
    t.clock.now = at(80);
    const report = await s.job.rotation.run();
    expect(report.scheduled).toEqual([7, 8, 9, 10]);
    expect(report.opened).toEqual([7]);
    const w7 = (await t.db.select().from(weeks).where(eq(weeks.id, 7)))[0];
    expect(w7?.startsAt.toISOString()).toBe('2027-02-15T00:00:00.000Z');
    // The first session expired (30 days) during the outage.
    const fresh = await newGuest(t.app, '10.0.0.9');
    const res = await t.app.inject({
      method: 'GET',
      url: '/week/current',
      headers: bearer(fresh.token),
    });
    expect(WeekCurrentResponse.parse(res.json())).toMatchObject({ week: 7, status: 'open' });
  });
});

describe('week routes', () => {
  it('need a session', async () => {
    await setup(at(0));
    for (const url of ['/week/current', '/building/1']) {
      const res = await t.app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(401);
      expect(ErrorResponse.parse(res.json()).error).toBe('unauthorized');
    }
  });

  it('reject malformed week ids', async () => {
    const s = await setup(at(0));
    for (const id of ['abc', '0', '-1', '1.5']) {
      const res = await s.get(`/building/${id}`);
      expect(res.statusCode).toBe(400);
      expect(ErrorResponse.parse(res.json()).error).toBe('bad_request');
    }
    expect((await s.get('/building/999')).statusCode).toBe(404);
  });

  it('report no week when nothing is scheduled', async () => {
    const { token } = await newGuest(t.app);
    const res = await t.app.inject({ method: 'GET', url: '/week/current', headers: bearer(token) });
    expect(res.statusCode).toBe(404);
    expect(ErrorResponse.parse(res.json()).error).toBe('not_found');
  });
});
