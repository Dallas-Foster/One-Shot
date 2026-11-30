// The database itself enforces the spec's integrity rules, whatever the routes do.
import { describe, expect, it } from 'vitest';
import { isUniqueViolation } from '../db/client';
import { buildings, rankedRuns, users, weeks } from '../db/schema';
import { useTestApp } from './helpers';

const t = useTestApp();

async function seedWeek(): Promise<void> {
  await t.db.insert(buildings).values({ id: 'b1', version: 1, name: 'B1', json: { floors: [] } });
  await t.db.insert(weeks).values({
    id: 1,
    buildingId: 'b1',
    buildingVersion: 1,
    startsAt: new Date('2026-11-30T00:00:00Z'),
    rankedOpensAt: new Date('2026-12-04T00:00:00Z'),
    rankedClosesAt: new Date('2026-12-06T23:59:59Z'),
  });
}

async function catchError(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (err) {
    return err;
  }
  throw new Error('expected the query to fail');
}

describe('schema constraints', () => {
  it('allows one ranked run per user per week', async () => {
    await seedWeek();
    const [user] = await t.db
      .insert(users)
      .values({ kind: 'email', externalId: 'a@x', displayName: 'A', friendCode: 'AAAAAA' })
      .returning();
    const run = { userId: user!.id, weekId: 1, entry: 0, seed: 0xfffffff0 };
    await t.db.insert(rankedRuns).values(run);
    const err = await catchError(t.db.insert(rankedRuns).values({ ...run, entry: 1 }));
    expect(isUniqueViolation(err, 'ranked_runs_user_week_unique')).toBe(true);
  });

  it('stores uint32 seeds and hashes exactly', async () => {
    await seedWeek();
    const [user] = await t.db
      .insert(users)
      .values({ kind: 'guest', displayName: 'G', friendCode: 'BBBBBB' })
      .returning();
    const [run] = await t.db
      .insert(rankedRuns)
      .values({ userId: user!.id, weekId: 1, entry: 0, seed: 4294967295, claimedHash: 4000000000 })
      .returning();
    expect(run?.seed).toBe(4294967295);
    expect(run?.claimedHash).toBe(4000000000);
    expect(run?.status).toBe('started');
    expect(run?.inputs).toBe('');
  });

  it('keeps friend codes and (kind, external_id) unique', async () => {
    await t.db
      .insert(users)
      .values({ kind: 'crazygames', externalId: 'cg1', displayName: 'A', friendCode: 'CCCCCC' });
    const dupCode = await catchError(
      t.db.insert(users).values({ kind: 'guest', displayName: 'B', friendCode: 'CCCCCC' }),
    );
    expect(isUniqueViolation(dupCode, 'users_friend_code_unique')).toBe(true);
    const dupExternal = await catchError(
      t.db
        .insert(users)
        .values({ kind: 'crazygames', externalId: 'cg1', displayName: 'C', friendCode: 'DDDDDD' }),
    );
    expect(isUniqueViolation(dupExternal, 'users_kind_external_id_unique')).toBe(true);
    // Same external id under another kind is fine; guests have none.
    await t.db
      .insert(users)
      .values({ kind: 'email', externalId: 'cg1', displayName: 'D', friendCode: 'EEEEEE' });
    await t.db.insert(users).values({ kind: 'guest', displayName: 'E', friendCode: 'FFFFFF' });
    await t.db.insert(users).values({ kind: 'guest', displayName: 'F', friendCode: 'GGGGGG' });
  });
});
