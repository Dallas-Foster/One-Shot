// Owning, buying and equipping items. Buying with Loot and granting a paid purchase each run in
// one transaction, so a player is never charged without the item or given it without paying.
// A refund takes the items back the same way.
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import {
  DEFAULT_MASK,
  FOUNDER_PACK,
  catalogItem,
  grantsOf,
  type CatalogItem,
} from '@one-job/shared';
import type { Db, DbOrTx, Tx } from '../db/client';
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

/** Rows a purchase adds. A pack is kept in the inventory too, so it cannot be bought twice. */
function inventoryIds(item: CatalogItem): readonly string[] {
  return item.kind === 'pack' ? [item.id, ...grantsOf(item)] : [item.id];
}

/** Grants and refunds for one player queue on their row. False if there is no such user. */
async function lockUser(tx: Tx, userId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .for('update');
  return rows.length > 0;
}

export type GrantOutcome = 'granted' | 'duplicate' | 'unknown_user' | 'unknown_item';

/**
 * Record a paid purchase and grant its items in one transaction. Idempotent by providerRef: a
 * repeat finds the purchase row already there and grants nothing.
 */
export async function grantPurchase(db: Db, p: PaidPurchase): Promise<GrantOutcome> {
  const item = catalogItem(p.itemId);
  if (item === undefined) return 'unknown_item';
  return db.transaction(async (tx) => {
    if (!(await lockUser(tx, p.userId))) return 'unknown_user';
    const inserted = await tx
      .insert(purchases)
      .values({ ...p, status: 'paid' })
      .onConflictDoNothing({ target: purchases.providerRef })
      .returning({ id: purchases.id });
    if (inserted.length === 0) return 'duplicate';
    await tx
      .insert(inventory)
      .values(
        inventoryIds(item).map((itemId) => ({ userId: p.userId, itemId, source: p.provider })),
      )
      .onConflictDoNothing();
    if (item.id === FOUNDER_PACK) {
      await tx.update(users).set({ isFounder: true }).where(eq(users.id, p.userId));
    }
    return 'granted';
  });
}

export type RevokeOutcome = 'revoked' | 'duplicate' | 'unknown_user' | 'unknown_item';

/**
 * Mark a purchase refunded and take its items back, unequipping them, in one transaction.
 * Items another paid purchase also covers stay (a player charged twice gets one refunded), as do
 * items that did not come from a payment. The purchase row is written even if the grant has not
 * arrived yet, so a late "paid" event finds it and grants nothing.
 */
export async function revokePurchase(db: Db, p: PaidPurchase): Promise<RevokeOutcome> {
  const item = catalogItem(p.itemId);
  if (item === undefined) return 'unknown_item';
  return db.transaction(async (tx) => {
    if (!(await lockUser(tx, p.userId))) return 'unknown_user';
    const changed = await tx
      .insert(purchases)
      .values({ ...p, status: 'refunded' })
      .onConflictDoUpdate({
        target: purchases.providerRef,
        set: { status: 'refunded' },
        setWhere: ne(purchases.status, 'refunded'),
      })
      .returning({ id: purchases.id });
    if (changed.length === 0) return 'duplicate';

    const stillPaid = await tx
      .select({ itemId: purchases.itemId })
      .from(purchases)
      .where(and(eq(purchases.userId, p.userId), eq(purchases.status, 'paid')));
    const kept = new Set(
      stillPaid.flatMap((row) => {
        const other = catalogItem(row.itemId);
        return other === undefined ? [row.itemId] : inventoryIds(other);
      }),
    );
    const lost = inventoryIds(item).filter((id) => !kept.has(id));
    if (lost.length === 0) return 'revoked';
    const removed = await tx
      .delete(inventory)
      .where(
        and(
          eq(inventory.userId, p.userId),
          eq(inventory.source, p.provider),
          inArray(inventory.itemId, lost),
        ),
      )
      .returning({ itemId: inventory.itemId });
    if (removed.length > 0) {
      const ids = removed.map((row) => row.itemId);
      await tx
        .delete(equipped)
        .where(and(eq(equipped.userId, p.userId), inArray(equipped.itemId, ids)));
    }
    if (lost.includes(FOUNDER_PACK)) {
      await tx.update(users).set({ isFounder: false }).where(eq(users.id, p.userId));
    }
    return 'revoked';
  });
}
