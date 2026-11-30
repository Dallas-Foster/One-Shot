// Loot, the soft currency (docs/spec-money.md "Loot"): earned from dry runs (the first 10 each UTC
// day), the ranked shot, a clean getaway on the shot and rewarded ads (3 a day); spent on earnable
// masks. Every change is one conditional UPDATE, so concurrent requests can neither overspend nor
// pass a daily cap, and the users_loot_nonnegative CHECK backs that up.
import { and, eq, gte, sql } from 'drizzle-orm';
import { LOOT } from '@one-job/shared';
import type { DbOrTx } from '../db/client';
import { lootDays, rewardClaims, users } from '../db/schema';

/** The UTC calendar day of `ms`, as Postgres `date` text. */
export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Add Loot; returns the new balance (null if the user is gone). */
export async function addLoot(db: DbOrTx, userId: string, amount: number): Promise<number | null> {
  const [row] = await db
    .update(users)
    .set({ loot: sql`${users.loot} + ${amount}` })
    .where(eq(users.id, userId))
    .returning({ loot: users.loot });
  return row?.loot ?? null;
}

/** Take `cost` Loot if the balance covers it; returns the new balance, or null if it does not. */
export async function spendLoot(db: DbOrTx, userId: string, cost: number): Promise<number | null> {
  const [row] = await db
    .update(users)
    .set({ loot: sql`${users.loot} - ${cost}` })
    .where(and(eq(users.id, userId), gte(users.loot, cost)))
    .returning({ loot: users.loot });
  return row?.loot ?? null;
}

/** Count one more paid dry run today unless 10 are already paid. Null when capped. */
async function bumpDryRuns(db: DbOrTx, userId: string, day: string): Promise<number | null> {
  const [row] = await db
    .insert(lootDays)
    .values({ userId, day, dryRuns: 1 })
    .onConflictDoUpdate({
      target: [lootDays.userId, lootDays.day],
      set: { dryRuns: sql`${lootDays.dryRuns} + 1` },
      setWhere: sql`${lootDays.dryRuns} < ${LOOT.dryRunsPerDay}`,
    })
    .returning({ n: lootDays.dryRuns });
  return row?.n ?? null;
}

/** Count one more reward claim today unless 3 are already used. Null when capped. */
async function bumpRewards(db: DbOrTx, userId: string, day: string): Promise<number | null> {
  const [row] = await db
    .insert(rewardClaims)
    .values({ userId, day, count: 1 })
    .onConflictDoUpdate({
      target: [rewardClaims.userId, rewardClaims.day],
      set: { count: sql`${rewardClaims.count} + 1` },
      setWhere: sql`${rewardClaims.count} < ${LOOT.rewardsPerDay}`,
    })
    .returning({ n: rewardClaims.count });
  return row?.n ?? null;
}

/** A finished dry run: +20 Loot for each of the first 10 a day. Returns the Loot earned. */
export async function earnDryRun(db: DbOrTx, userId: string, nowMs: number): Promise<number> {
  const n = await bumpDryRuns(db, userId, utcDay(nowMs));
  if (n === null) return 0;
  await addLoot(db, userId, LOOT.dryRun);
  return LOOT.dryRun;
}

/** A rewarded ad: +100 Loot, at most 3 a day. Null once today's claims are used up. */
export async function claimReward(
  db: DbOrTx,
  userId: string,
  nowMs: number,
): Promise<{ loot: number; remaining: number } | null> {
  const n = await bumpRewards(db, userId, utcDay(nowMs));
  if (n === null) return null;
  const loot = await addLoot(db, userId, LOOT.reward);
  if (loot === null) return null;
  return { loot, remaining: LOOT.rewardsPerDay - n };
}
