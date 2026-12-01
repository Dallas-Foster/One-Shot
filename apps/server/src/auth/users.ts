// Creating and loading users. Guests have no external id; email and CrazyGames users are unique
// per (kind, external_id).
import { randomInt } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  NAME_COOLDOWN_HOURS,
  FRIEND_CODE_ALPHABET,
  type MeResponse,
  type UserKind,
} from '@one-job/shared';
import type { DbOrTx } from '../db/client';
import { equipped, inventory, users } from '../db/schema';

export type UserRow = typeof users.$inferSelect;

const FRIEND_CODE_LENGTH = 6;
const INSERT_ATTEMPTS = 8;

export function randomFriendCode(): string {
  let code = '';
  for (let i = 0; i < FRIEND_CODE_LENGTH; i++) {
    code += FRIEND_CODE_ALPHABET[randomInt(FRIEND_CODE_ALPHABET.length)];
  }
  return code;
}

/** Placeholder names, e.g. `Guest 4821` / `Crew 0397`. Never derived from an email address. */
export function randomDisplayName(prefix: 'Guest' | 'Thief'): string {
  return `${prefix} ${String(randomInt(10_000)).padStart(4, '0')}`;
}

export async function findUser(db: DbOrTx, id: string): Promise<UserRow | undefined> {
  return db.query.users.findFirst({ where: eq(users.id, id) });
}

export async function findExternalUser(
  db: DbOrTx,
  kind: Exclude<UserKind, 'guest'>,
  externalId: string,
): Promise<UserRow | undefined> {
  return db.query.users.findFirst({
    where: and(eq(users.kind, kind), eq(users.externalId, externalId)),
  });
}

interface NewUser {
  kind: UserKind;
  externalId: string | null;
  email: string | null;
  displayName: string;
}

/**
 * Inserts a user, or returns the existing one with the same (kind, external_id).
 * Uses ON CONFLICT DO NOTHING rather than catching errors so it is safe inside a transaction;
 * an empty result with no matching external user means the friend code collided, so retry.
 */
export async function findOrCreateUser(
  db: DbOrTx,
  values: NewUser,
): Promise<{ user: UserRow; created: boolean }> {
  for (let attempt = 0; attempt < INSERT_ATTEMPTS; attempt++) {
    if (values.kind !== 'guest' && values.externalId !== null) {
      const existing = await findExternalUser(db, values.kind, values.externalId);
      if (existing !== undefined) return { user: existing, created: false };
    }
    const [row] = await db
      .insert(users)
      .values({ ...values, friendCode: randomFriendCode() })
      .onConflictDoNothing()
      .returning();
    if (row !== undefined) return { user: row, created: true };
  }
  throw new Error('Could not allocate a unique friend code');
}

export async function createGuest(db: DbOrTx): Promise<UserRow> {
  const { user } = await findOrCreateUser(db, {
    kind: 'guest',
    externalId: null,
    email: null,
    displayName: randomDisplayName('Guest'),
  });
  return user;
}

export async function touchUser(db: DbOrTx, id: string, now: Date): Promise<void> {
  await db.update(users).set({ lastSeenAt: now }).where(eq(users.id, id));
}

/** The GET /me body, read fresh from the database. */
export async function loadMe(db: DbOrTx, id: string): Promise<MeResponse | null> {
  const user = await findUser(db, id);
  if (user === undefined) return null;
  const owned = await db
    .select()
    .from(inventory)
    .where(eq(inventory.userId, id))
    .orderBy(inventory.acquiredAt, inventory.itemId);
  const mask = await db.query.equipped.findFirst({
    where: and(eq(equipped.userId, id), eq(equipped.slot, 'mask')),
  });
  return {
    id: user.id,
    kind: user.kind,
    displayName: user.displayName,
    email: user.email,
    friendCode: user.friendCode,
    loot: user.loot,
    isFounder: user.isFounder,
    inventory: owned.map((row) => ({
      itemId: row.itemId,
      source: row.source,
      acquiredAt: row.acquiredAt.toISOString(),
    })),
    equipped: { mask: mask?.itemId ?? null },
    nameChangeableAt: nameChangeableAt(user),
  };
}

/** When the player may next choose a name: never for guests, else after the cooldown. */
export function nameChangeableAt(
  user: Pick<UserRow, 'kind' | 'nameSetAt'>,
  now = Date.now(),
): string | null {
  if (user.kind === 'guest') return null;
  if (user.nameSetAt === null) return null;
  const at = user.nameSetAt.getTime() + NAME_COOLDOWN_HOURS * 3_600_000;
  return at > now ? new Date(at).toISOString() : null;
}
