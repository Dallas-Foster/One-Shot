// Every API request and response shape (CLAUDE.md rule 7, docs/spec-server.md "API endpoints").
// Each schema and its inferred type share a name: `MeResponse` is both the zod value and the type.
import { z } from 'zod';
import { BuildingJson } from './building';
import { FriendCode } from './schemas-friends';

export * from './schemas-friends';
export * from './schemas-runs';
export * from './schemas-shop';

export const UserKind = z.enum(['guest', 'email', 'crazygames']);
export type UserKind = z.infer<typeof UserKind>;

export const InventorySource = z.enum(['loot', 'stripe', 'crazygames', 'grant']);
export type InventorySource = z.infer<typeof InventorySource>;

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
  /**
   * When the player may next choose a name (null: now). Guests can't choose one. Defaults to null
   * so a client never breaks against a server that predates the field (a deploy in progress).
   */
  nameChangeableAt: z.iso.datetime().nullable().default(null),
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
  // T16: ranked and dry runs
  'forbidden',
  'ranked_closed',
  'week_closed',
  'shot_taken',
  'out_of_order',
  'run_not_active',
  'inputs_incomplete',
  'claim_mismatch',
  // T17: friends
  'too_many_friends',
  // T19: shop and rewards
  'not_enough_loot',
  'already_owned',
  'not_owned',
  'not_for_sale',
  'reward_limit',
  'name_taken',
  'too_soon',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

/** Body of every non-2xx response. */
export const ErrorResponse = z.object({
  error: ApiErrorCode,
  message: z.string().optional(),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;

// --- Weeks and buildings (T15) -----------------------------------------------------------

export const WeekStatus = z.enum(['scheduled', 'open', 'closed', 'ranked']);
export type WeekStatus = z.infer<typeof WeekStatus>;

/**
 * GET /week/current: the week whose Monday-to-Monday span contains the server time.
 * Times are ISO 8601 UTC; the `*Open` flags and `unlockedFloors` are computed from the server
 * clock (`status` is the rotation job's view and may trail it by up to a minute).
 */
export const WeekCurrentResponse = z.object({
  /** Week number: what share cards show as "ONE JOB #12". */
  week: z.number().int().positive(),
  buildingId: z.string(),
  buildingVersion: z.number().int().positive(),
  buildingName: z.string(),
  status: WeekStatus,
  startsAt: z.iso.datetime(),
  rankedOpensAt: z.iso.datetime(),
  rankedClosesAt: z.iso.datetime(),
  /** When the next week starts. */
  endsAt: z.iso.datetime(),
  /** When each floor opens, by index (0 = ground). */
  floorOpensAt: z.array(z.iso.datetime()),
  /** Floors open now, counted from the ground up. */
  unlockedFloors: z.number().int().nonnegative(),
  getawayOpensAt: z.iso.datetime(),
  getawayOpen: z.boolean(),
  rankedOpen: z.boolean(),
  serverTime: z.iso.datetime(),
  /** Ranked shots taken this week (voided runs excluded). */
  crews: z.number().int().nonnegative(),
  /** The best validated score this week, whole dollars; null before any. */
  topTake: z.number().int().nonnegative().nullable(),
});
export type WeekCurrentResponse = z.infer<typeof WeekCurrentResponse>;

/** Route parameter for /building/:weekId, /boards/:weekId and /results/:weekId/me. */
export const WeekIdParams = z.object({
  weekId: z.coerce.number().int().positive().max(2_147_483_647),
});
export type WeekIdParams = z.infer<typeof WeekIdParams>;

/**
 * GET /building/:weekId. `building` keeps every floor slot so it stays a valid sim Building,
 * but floors at index ≥ unlockedFloors are sealed: all wall apart from the stairs landings,
 * with nothing on them (no guards, loot, entries or vault code). Exits are empty until the
 * getaway opens on Thursday. Run it with createRun(building, { unlockedFloors, ... }).
 */
export const BuildingResponse = z.object({
  weekId: z.number().int().positive(),
  unlockedFloors: z.number().int().positive(),
  getawayOpen: z.boolean(),
  building: BuildingJson,
});
export type BuildingResponse = z.infer<typeof BuildingResponse>;
