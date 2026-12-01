import { asc } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildings, weeks } from '../db/schema';
import { createRotation } from '../jobs/rotate';
import { every } from '../jobs/scheduler';
import { pickBuilding, SCHEDULE_WEEKS } from '../weeks/schedule';
import { seedWeeks } from '../weeks/seed';
import { BuildingVersionConflict } from '../weeks/store';
import { useTestApp } from './helpers';
import { BUILDING_001, MON, at, copyOf001, testRotation } from './weeks-helpers';

const t = useTestApp();

const allWeeks = () => t.db.select().from(weeks).orderBy(asc(weeks.id));
const plan = async () => (await allWeeks()).map((w) => `${w.buildingId}@${w.buildingVersion}`);

describe('pickBuilding', () => {
  const c = (id: string) => ({ id, version: 1 });

  it('prefers buildings that have never run, lowest id first', () => {
    expect(pickBuilding([c('b'), c('a'), c('c')], new Map())).toEqual(c('a'));
    expect(pickBuilding([c('b'), c('a')], new Map([['a', 5]]))).toEqual(c('b'));
  });

  it('repeats the building that ran longest ago once all have run', () => {
    const used = new Map([
      ['a', 30],
      ['b', 10],
      ['c', 20],
    ]);
    expect(pickBuilding([c('a'), c('b'), c('c')], used)).toEqual(c('b'));
    expect(pickBuilding([], used)).toBeUndefined();
  });

  it('launches the three buildings as weeks 1, 2 and 3, then repeats building 1', () => {
    const all = [c('building-003'), c('building-001'), c('building-002')];
    const used = new Map<string, number>();
    const weeks: string[] = [];
    for (let week = 1; week <= 4; week++) {
      const pick = pickBuilding(all, used);
      if (pick === undefined) throw new Error('nothing to schedule');
      weeks.push(pick.id);
      used.set(pick.id, week);
    }
    expect(weeks).toEqual(['building-001', 'building-002', 'building-003', 'building-001']);
  });
});

describe('seedWeeks', () => {
  it('stores buildings and schedules this week and the next three', async () => {
    const report = await seedWeeks(t.db, [BUILDING_001], at(2, 15));
    expect(report.buildings).toEqual([
      { id: 'building-001', version: BUILDING_001.version, result: 'inserted' },
    ]);
    expect(report.weeks.map((w) => w.id)).toEqual([1, 2, 3, 4]);
    expect(SCHEDULE_WEEKS).toBe(4);
    const rows = await allWeeks();
    expect(rows.map((w) => w.startsAt.getTime())).toEqual([at(0), at(7), at(14), at(21)]);
    expect(rows[0]).toMatchObject({
      status: 'scheduled',
      buildingId: 'building-001',
      buildingVersion: BUILDING_001.version,
    });
    expect(rows[0]?.rankedOpensAt.toISOString()).toBe('2026-12-04T00:00:00.000Z');
    expect(rows[0]?.rankedClosesAt.toISOString()).toBe('2026-12-06T23:59:59.000Z');
  });

  it('is safe to run again', async () => {
    await seedWeeks(t.db, [BUILDING_001], at(0));
    const again = await seedWeeks(t.db, [BUILDING_001], at(1));
    expect(again.buildings[0]?.result).toBe('unchanged');
    expect(again.weeks).toEqual([]);
    expect(await allWeeks()).toHaveLength(4);
  });

  it('refuses changed content under the same version, and changes nothing', async () => {
    await seedWeeks(t.db, [BUILDING_001], at(0));
    const edited = { ...structuredClone(BUILDING_001), name: 'Renamed Bank' };
    await expect(seedWeeks(t.db, [copyOf001('building-002'), edited], at(8))).rejects.toThrow(
      BuildingVersionConflict,
    );
    expect(await t.db.select().from(buildings)).toHaveLength(1);
    expect(await allWeeks()).toHaveLength(4);
  });

  it('refuses buildings that are malformed or fail sim validation', async () => {
    await expect(seedWeeks(t.db, [{ id: 'x' }], at(0))).rejects.toThrow();
    const broken = { ...structuredClone(BUILDING_001), unlockDay: [0, 1] };
    await expect(seedWeeks(t.db, [broken], at(0))).rejects.toThrow(/unlockDay/);
    expect(await allWeeks()).toHaveLength(0);
  });

  it('starts week 1 on a chosen Monday', async () => {
    await seedWeeks(t.db, [BUILDING_001], at(2), { firstStart: MON + 14 * 86_400_000 });
    const rows = await allWeeks();
    expect(rows.map((w) => w.startsAt.getTime())).toEqual([at(14), at(21), at(28), at(35)]);
    await expect(seedWeeks(t.db, [], at(2), { firstStart: at(1) })).rejects.toThrow(/Monday/);
  });

  it('schedules nothing without buildings', async () => {
    expect((await seedWeeks(t.db, [], at(0))).weeks).toEqual([]);
  });
});

describe('building rotation', () => {
  it('uses new buildings first, then repeats the oldest, on their latest version', async () => {
    const ids = ['building-001', 'building-002', 'building-003'];
    await seedWeeks(t.db, [BUILDING_001, copyOf001(ids[1]!), copyOf001(ids[2]!)], at(0));
    expect(await plan()).toEqual([
      `building-001@${BUILDING_001.version}`,
      'building-002@1',
      'building-003@1',
      `building-001@${BUILDING_001.version}`,
    ]);
    // A fixed version of 002 arrives; the next new week (a repeat of 002) uses it.
    await seedWeeks(t.db, [copyOf001('building-002', 2)], at(0));
    t.clock.now = at(7);
    await testRotation(t).rotation.run();
    expect((await plan()).slice(1)).toEqual([
      'building-002@1',
      'building-003@1',
      `building-001@${BUILDING_001.version}`,
      'building-002@2',
    ]);
  });
});

describe('running out of new buildings', () => {
  it('warns once a day when fewer than 2 upcoming weeks bring a new building', async () => {
    await seedWeeks(t.db, [BUILDING_001], at(0));
    t.clock.now = at(0, 0, 1);
    const job = testRotation(t);
    expect(await job.rotation.run()).toMatchObject({ newBuildingsAhead: 0, alerted: true });
    expect(job.logs.filter((l) => l.level === 'warn')).toHaveLength(1);
    expect(job.logs[0]?.msg).toMatch(/only 0 new buildings/);
    expect(job.mail).toEqual([]);

    t.clock.now = at(0, 18);
    expect((await job.rotation.run()).alerted).toBe(false);
    t.clock.now = at(1, 0, 1);
    expect((await job.rotation.run()).alerted).toBe(true);
  });

  it('emails ALERT_EMAIL when it is set', async () => {
    await seedWeeks(t.db, [BUILDING_001, copyOf001('building-002')], at(0));
    const job = testRotation(t, 'ops@example.com');
    t.clock.now = at(0, 1);
    expect(await job.rotation.run()).toMatchObject({ newBuildingsAhead: 1, alerted: true });
    expect(job.mail).toHaveLength(1);
    expect(job.mail[0]).toMatchObject({ to: 'ops@example.com' });
    expect(job.mail[0]?.subject).toMatch(/only 1 new building scheduled/);
  });

  it('stays quiet with enough new buildings ahead', async () => {
    const more = ['building-002', 'building-003'].map((id) => copyOf001(id));
    await seedWeeks(t.db, [BUILDING_001, ...more], at(0));
    t.clock.now = at(0, 1);
    const job = testRotation(t, 'ops@example.com');
    expect(await job.rotation.run()).toMatchObject({ newBuildingsAhead: 2, alerted: false });
    expect(job.mail).toEqual([]);
  });

  it('logs a failed alert email without failing the rotation', async () => {
    await seedWeeks(t.db, [BUILDING_001], at(0));
    const errors: (string | undefined)[] = [];
    const rotation = createRotation({
      db: t.db,
      now: () => at(0, 1),
      mailer: { send: () => Promise.reject(new Error('mail down')) },
      alertEmail: 'ops@example.com',
      log: { info: () => {}, warn: () => {}, error: (_obj, msg) => errors.push(msg) },
    });
    expect(await rotation.run()).toMatchObject({ alerted: false, opened: [1] });
    expect(errors).toEqual(['rotation alert email failed']);
  });
});

describe('every (scheduler)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs now, then on each interval boundary, never overlapping', async () => {
    vi.useFakeTimers({ now: at(0, 10, 0, 20) });
    let calls = 0;
    let release: () => void = () => {};
    const task = () => {
      calls++;
      return calls === 2 ? new Promise<void>((r) => (release = r)) : Promise.resolve();
    };
    const job = every(60_000, task, () => {});
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(39_999);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1); // 10:01:00
    expect(calls).toBe(2);
    await vi.advanceTimersByTimeAsync(180_000); // still running: no second copy
    expect(calls).toBe(2);
    release();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toBe(3);
    await job.stop();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(calls).toBe(3);
  });

  it('reports a failed run and keeps going', async () => {
    vi.useFakeTimers({ now: at(0) });
    const errors: unknown[] = [];
    let calls = 0;
    const job = every(
      60_000,
      () => (calls++ === 0 ? Promise.reject(new Error('db down')) : Promise.resolve()),
      (e) => errors.push(e),
    );
    await vi.advanceTimersByTimeAsync(60_000);
    expect(errors).toHaveLength(1);
    expect(calls).toBe(2);
    await job.stop();
  });
});
