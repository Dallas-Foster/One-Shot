// Folds a guest into the account it signs in to, then deletes the guest
// (docs/spec-server.md: /auth/magic/verify "merges the current guest's practice data and Loot").
import { sql } from 'drizzle-orm';
import type { Tx } from '../db/client';

/**
 * - Loot: added together.
 * - Practice bests: per week, keep the higher score (fewer ticks breaks a tie).
 * - Inventory: union; the account's own row wins on duplicates.
 * - Equipped: the account keeps its choice; the guest's fills an empty slot.
 * - Reward claims and daily dry-run Loot counts: added per day, so signing in cannot reset a
 *   daily cap.
 * Guests cannot start ranked runs, add friends or buy, so nothing else needs moving.
 * Run inside a transaction.
 */
export async function mergeGuestInto(tx: Tx, guestId: string, targetId: string): Promise<void> {
  if (guestId === targetId) return;
  await tx.execute(sql`
    UPDATE users SET loot = users.loot + g.loot
    FROM users g WHERE users.id = ${targetId} AND g.id = ${guestId} AND g.kind = 'guest'`);
  await tx.execute(sql`
    INSERT INTO practice_bests (user_id, week_id, score, ticks, inputs, updated_at)
    SELECT ${targetId}, week_id, score, ticks, inputs, updated_at
    FROM practice_bests WHERE user_id = ${guestId}
    ON CONFLICT (user_id, week_id) DO UPDATE
    SET score = EXCLUDED.score, ticks = EXCLUDED.ticks, inputs = EXCLUDED.inputs,
        updated_at = EXCLUDED.updated_at
    WHERE EXCLUDED.score > practice_bests.score
       OR (EXCLUDED.score = practice_bests.score AND EXCLUDED.ticks < practice_bests.ticks)`);
  await tx.execute(sql`
    INSERT INTO inventory (user_id, item_id, source, acquired_at)
    SELECT ${targetId}, item_id, source, acquired_at FROM inventory WHERE user_id = ${guestId}
    ON CONFLICT DO NOTHING`);
  await tx.execute(sql`
    INSERT INTO equipped (user_id, slot, item_id)
    SELECT ${targetId}, slot, item_id FROM equipped WHERE user_id = ${guestId}
    ON CONFLICT DO NOTHING`);
  await tx.execute(sql`
    INSERT INTO reward_claims (user_id, day, count)
    SELECT ${targetId}, day, count FROM reward_claims WHERE user_id = ${guestId}
    ON CONFLICT (user_id, day) DO UPDATE SET count = reward_claims.count + EXCLUDED.count`);
  await tx.execute(sql`
    INSERT INTO loot_days (user_id, day, dry_runs)
    SELECT ${targetId}, day, dry_runs FROM loot_days WHERE user_id = ${guestId}
    ON CONFLICT (user_id, day) DO UPDATE SET dry_runs = loot_days.dry_runs + EXCLUDED.dry_runs`);
  await tx.execute(sql`DELETE FROM users WHERE id = ${guestId} AND kind = 'guest'`);
}
