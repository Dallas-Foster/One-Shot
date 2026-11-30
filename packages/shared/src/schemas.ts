// Every API request and response shape (CLAUDE.md rule 7, docs/spec-server.md "API endpoints").
// Each schema and its inferred type share a name: `MeResponse` is both the zod value and the type.
import { z } from 'zod';

export const UserKind = z.enum(['guest', 'email', 'crazygames']);
export type UserKind = z.infer<typeof UserKind>;

export const InventorySource = z.enum(['loot', 'stripe', 'crazygames', 'grant']);
export type InventorySource = z.infer<typeof InventorySource>;

/** 6 characters from an alphabet without look-alikes (no 0/O, 1/I/L). */
export const FRIEND_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const FriendCode = z.string().regex(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);

export const InventoryEntry = z.object({
  itemId: z.string(),
  source: InventorySource,
  acquiredAt: z.iso.datetime(),
});
export type InventoryEntry = z.infer<typeof InventoryEntry>;

/** GET /me: profile, Loot balance, inventory and equipped mask. */
export const MeResponse = z.object({
  id: z.uuid(),
  kind: UserKind,
  displayName: z.string(),
  email: z.string().nullable(),
  friendCode: FriendCode,
  loot: z.number().int().nonnegative(),
  isFounder: z.boolean(),
  inventory: z.array(InventoryEntry),
  equipped: z.object({ mask: z.string().nullable() }),
});
export type MeResponse = z.infer<typeof MeResponse>;

/** Every /auth/* route that signs someone in answers with a session token and the profile. */
export const SessionResponse = z.object({
  token: z.string(),
  user: MeResponse,
});
export type SessionResponse = z.infer<typeof SessionResponse>;

/** POST /auth/magic/start. The email is trimmed and lower-cased before it is validated. */
export const MagicStartRequest = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
});
export type MagicStartRequest = z.infer<typeof MagicStartRequest>;

export const OkResponse = z.object({ ok: z.literal(true) });
export type OkResponse = z.infer<typeof OkResponse>;

/** POST /auth/magic/verify. Send the guest session as the bearer token to merge its data. */
export const MagicVerifyRequest = z.object({
  token: z.string().min(16).max(128),
});
export type MagicVerifyRequest = z.infer<typeof MagicVerifyRequest>;

/** POST /auth/crazygames: the token from the CrazyGames SDK's getUserToken(). */
export const CrazyGamesAuthRequest = z.object({
  token: z.string().min(1).max(8192),
});
export type CrazyGamesAuthRequest = z.infer<typeof CrazyGamesAuthRequest>;

export const ApiErrorCode = z.enum([
  'bad_request',
  'unauthorized',
  'invalid_token',
  'too_many_accounts',
  'rate_limited',
  'not_configured',
  'upstream_unavailable',
  'not_found',
  'internal',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

/** Body of every non-2xx response. */
export const ErrorResponse = z.object({
  error: ApiErrorCode,
  message: z.string().optional(),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;
