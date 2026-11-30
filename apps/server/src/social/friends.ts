// Friendships, stored in both directions (docs/spec-server.md friendships table).
import { sql } from 'drizzle-orm';
import type { Friend } from '@one-job/shared';
import type { DbOrTx, Tx } from '../db/client';

type FriendRow = {
  display_name: string;
  friend_code: string;
  is_founder: boolean;
  mask: string | null;
};

const toFriend = (r: FriendRow): Friend => ({
  displayName: r.display_name,
  friendCode: r.friend_code,
  isFounder: r.is_founder,
  mask: r.mask,
});

const SELECT_FRIEND = sql`
  SELECT u.id, u.display_name, u.friend_code, u.is_founder, e.item_id AS mask
  FROM users u LEFT JOIN equipped e ON e.user_id = u.id AND e.slot = 'mask'`;

/** A signed-in account by friend code. Guests have codes but cannot be added. */
export async function findMemberByCode(
  db: DbOrTx,
  code: string,
): Promise<(Friend & { id: string }) | undefined> {
  const [row] = await db.execute<FriendRow & { id: string }>(
    sql`${SELECT_FRIEND} WHERE u.friend_code = ${code} AND u.kind <> 'guest'`,
  );
  return row === undefined ? undefined : { id: row.id, ...toFriend(row) };
}

export async function countFriends(db: DbOrTx, userId: string): Promise<number> {
  const [row] = await db.execute<{ n: number | string }>(
    sql`SELECT count(*) AS n FROM friendships WHERE user_id = ${userId}`,
  );
  return Number(row?.n ?? 0);
}

/** Row-locks both users in id order, so two crews adding each other at once cannot deadlock. */
export async function lockUsers(tx: Tx, ids: readonly string[]): Promise<void> {
  const sorted = [...ids].sort();
  await tx.execute(
    sql`SELECT id FROM users WHERE id IN (${sql.join(
      sorted.map((id) => sql`${id}`),
      sql`, `,
    )}) ORDER BY id FOR UPDATE`,
  );
}

export async function areFriends(db: DbOrTx, a: string, b: string): Promise<boolean> {
  const rows = await db.execute(
    sql`SELECT 1 FROM friendships WHERE user_id = ${a} AND friend_id = ${b}`,
  );
  return rows.length > 0;
}

/** Adds the friendship both ways. Returns false when it already existed. */
export async function addFriendship(tx: Tx, a: string, b: string): Promise<boolean> {
  const inserted = await tx.execute<{ user_id: string }>(sql`
    INSERT INTO friendships (user_id, friend_id) VALUES (${a}, ${b}), (${b}, ${a})
    ON CONFLICT DO NOTHING RETURNING user_id`);
  return inserted.length > 0;
}

export async function listFriends(db: DbOrTx, userId: string): Promise<Friend[]> {
  const rows = await db.execute<FriendRow>(sql`${SELECT_FRIEND}
    JOIN friendships f ON f.friend_id = u.id
    WHERE f.user_id = ${userId}
    ORDER BY lower(u.display_name), u.friend_code`);
  return [...rows].map(toFriend);
}
