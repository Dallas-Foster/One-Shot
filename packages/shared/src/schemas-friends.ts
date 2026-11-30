// Friends (T17; docs/spec-server.md POST /friends, GET /friends). Re-exported by schemas.ts.
// Only signed-in accounts have friends: a guest is deleted when it signs in, so its code would
// stop working.
import { z } from 'zod';

/** 6 characters from an alphabet without look-alikes (no 0/O, 1/I/L). */
export const FRIEND_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const FriendCode = z.string().regex(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);

/** Most friends one account can have. */
export const MAX_FRIENDS = 200;

/** POST /friends. The code is trimmed and upper-cased first, so "ab3 kq7" pasted works too. */
export const AddFriendRequest = z.object({
  code: z
    .string()
    .max(32)
    .transform((s) => s.replace(/[\s-]/g, '').toUpperCase())
    .pipe(FriendCode),
});
export type AddFriendRequest = z.input<typeof AddFriendRequest>;

export const Friend = z.object({
  displayName: z.string(),
  friendCode: FriendCode,
  isFounder: z.boolean(),
  /** Equipped mask item id. */
  mask: z.string().nullable(),
});
export type Friend = z.infer<typeof Friend>;

/** POST /friends: the friend just added (adding someone twice is fine and answers the same). */
export const AddFriendResponse = z.object({ friend: Friend, added: z.boolean() });
export type AddFriendResponse = z.infer<typeof AddFriendResponse>;

/** GET /friends, by display name. */
export const FriendsResponse = z.object({ friends: z.array(Friend) });
export type FriendsResponse = z.infer<typeof FriendsResponse>;
