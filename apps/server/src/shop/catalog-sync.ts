// Copies packages/shared/src/catalog.ts into the `items` and `pack_items` tables, which inventory,
// equipped and purchases reference. Runs at start-up (main.ts), from `pnpm db:seed` and in tests.
// Idempotent; an item dropped from the catalog is kept (players still own it) but made inactive.
import { notInArray, sql } from 'drizzle-orm';
import { CATALOG } from '@one-job/shared';
import type { DbOrTx } from '../db/client';
import { items, packItems } from '../db/schema';

export async function syncCatalog(db: DbOrTx): Promise<void> {
  const ids = CATALOG.map((i) => i.id);
  await db
    .insert(items)
    .values(
      CATALOG.map((i) => ({
        id: i.id,
        kind: i.kind,
        name: i.name,
        priceCents: i.priceCents,
        lootCost: i.lootCost,
        active: true,
      })),
    )
    .onConflictDoUpdate({
      target: items.id,
      set: {
        kind: sql`excluded.kind`,
        name: sql`excluded.name`,
        priceCents: sql`excluded.price_cents`,
        lootCost: sql`excluded.loot_cost`,
        active: true,
      },
    });
  await db.update(items).set({ active: false }).where(notInArray(items.id, ids));
  const rows = CATALOG.flatMap((p) =>
    (p.contents ?? []).map((itemId) => ({ packId: p.id, itemId })),
  );
  if (rows.length > 0) await db.insert(packItems).values(rows).onConflictDoNothing();
}
