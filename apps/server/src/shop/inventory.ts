// Owning, buying and equipping items. Buying with Loot and granting a paid purchase each run in
// one transaction, so a player is never charged without the item or given it without paying.
import { and, eq, sql } from 'drizzle-orm';
import {
  DEFAULT_MASK,
  FOUNDER_PACK,
  catalogItem,
  grantsOf,
  type CatalogItem,
} from '@one-job/shared';
import type { Db, DbOrTx } from '../db/client';
import { equipped, inventory, purchases, users } from '../db/schema';
import { HttpError } from '../http';
import { spendLoot } from './loot';

/** Everyone owns the default mask; anything else needs an inventory row. */
export async function ownsItem(db: DbOrTx, userId: string, itemId: string): Promise<boolean> {
  if (itemId === DEFAULT_MASK) return true;
  const rows = await db
    .select({ itemId: inventory.itemId })
    .from(inventory)
    .where(and(eq(inventory.userId, userId), eq(inventory.itemId, itemId)))
    .limit(1);
  return rows.length > 0;
}

/**
 * Spend Loot on an earnable item. The user row is locked so two purchases by the same player
 * queue; the spend is conditional on the balance, so Loot cannot go negative.
 */
export async function buyWithLoot(db: Db, userId: string, item: CatalogItem): Promise<void> {
  const cost = item.lootCost;
  if (cost === null) throw new HttpError(409, 'not_for_sale', 'this item is not sold for Loot');
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT 1 FROM ${users} WHERE ${users.id} = ${userId} FOR UPDATE`);
    if (await ownsItem(tx, userId, item.id)) {
      throw new HttpError(409, 'already_owned', 'you already own this');
    }
    if ((await spendLoot(tx, userId, cost)) === null) {
      throw new HttpError(409, 'not_enough_loot', `this costs ${cost} Loot`);
    }
    await tx.insert(inventory).values({ userId, itemId: item.id, source: 'loot' });
  });
}

/** Put on an owned mask, or the default (null). */
export async function equipMask(db: DbOrTx, userId: string, itemId: string | null): Promise<void> {
  if (itemId === null || itemId === DEFAULT_MASK) {
    await db.delete(equipped).where(and(eq(equipped.userId, userId), eq(equipped.slot, 'mask')));
    return;
  }
  const item = catalogItem(itemId);
  if (item === undefined || item.kind !== 'mask') {
    throw new HttpError(400, 'bad_request', 'that is not a mask');
  }
  if (!(await ownsItem(db, userId, itemId))) {
    throw new HttpError(403, 'not_owned', 'you do not own this mask');
  }
  await db
    .insert(equipped)
    .values({ userId, slot: 'mask', itemId })
    .onConflictDoUpdate({ target: [equipped.userId, equipped.slot], set: { itemId } });
}

export type PaidPurchase = {
  provider: 'stripe';
  /** Checkout Session id: unique, so a webhook delivered twice grants once. */
  providerRef: string;
  userId: string;
  itemId: string;
  amountCents: number;
  currency: string;
};

export type GrantOutcome = 'granted' | 'duplicate' | 'unknown_user' | 'unknown_item';

/**
 * Record a paid purchase and grant its items in one transaction. Idempotent by providerRef: a
 * repeat finds the purchase row already there and grants nothing.
 */
export async function grantPurchase(db: Db, p: PaidPurchase): Promise<GrantOutcome> {
  const item = catalogItem(p.itemId);
  if (item === undefined) return 'unknown_item';
  return db.transaction(async (tx) => {
    const user = await tx.query.users.findFirst({ where: eq(users.id, p.userId) });
    if (user === undefined) return 'unknown_user';
    const inserted = await tx
      .insert(purchases)
      .values({ ...p, status: 'paid' })
      .onConflictDoNothing({ target: purchases.providerRef })
      .returning({ id: purchases.id });
    if (inserted.length === 0) return 'duplicate';
    // A pack is kept in the inventory too, so it cannot be bought twice.
    const ids = item.kind === 'pack' ? [item.id, ...grantsOf(item)] : [item.id];
    await tx
      .insert(inventory)
      .values(ids.map((itemId) => ({ userId: p.userId, itemId, source: p.provider })))
      .onConflictDoNothing();
    if (item.id === FOUNDER_PACK) {
      await tx.update(users).set({ isFounder: true }).where(eq(users.id, p.userId));
    }
    return 'granted';
  });
}
