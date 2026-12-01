// Drizzle tables for every row of docs/spec-server.md "Database schema".
// After editing, run `pnpm --filter @one-job/server db:generate` to write a new SQL migration.
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const tz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
/** uint32 values (seeds, hashes) do not fit a Postgres int4. */
const u32 = (name: string) => bigint(name, { mode: 'number' });

export const userKind = pgEnum('user_kind', ['guest', 'email', 'crazygames']);
export const weekStatus = pgEnum('week_status', ['scheduled', 'open', 'closed', 'ranked']);
export const runStatus = pgEnum('run_status', [
  'started',
  'finished',
  'validated',
  'rejected',
  'voided',
]);
export const itemKind = pgEnum('item_kind', ['mask', 'outfit', 'vehicle', 'pack']);
export const inventorySource = pgEnum('inventory_source', [
  'loot',
  'stripe',
  'crazygames',
  'grant',
]);
export const equipSlot = pgEnum('equip_slot', ['mask']);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: userKind('kind').notNull(),
    /** Lower-cased email for `email`, CrazyGames userId for `crazygames`, null for guests. */
    externalId: text('external_id'),
    email: text('email'),
    displayName: text('display_name').notNull(),
    /** When the player last chose their name (POST /me/name); null while it is a generated one. */
    nameSetAt: tz('name_set_at'),
    friendCode: text('friend_code').notNull().unique('users_friend_code_unique'),
    loot: integer('loot').notNull().default(0),
    isFounder: boolean('is_founder').notNull().default(false),
    createdAt: tz('created_at').notNull().defaultNow(),
    lastSeenAt: tz('last_seen_at').notNull().defaultNow(),
  },
  (t) => [
    unique('users_kind_external_id_unique').on(t.kind, t.externalId),
    // Chosen names are unique ignoring case (generated "Thief 1234" names may repeat).
    uniqueIndex('users_chosen_name_unique')
      .on(sql`lower(${t.displayName})`)
      .where(sql`${t.nameSetAt} is not null`),
    // Spending is a conditional UPDATE, and this backs it up: Loot can never go negative.
    check('users_loot_nonnegative', sql`${t.loot} >= 0`),
  ],
);

const userRef = (name: string) =>
  uuid(name)
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

export const magicLinks = pgTable('magic_links', {
  /** SHA-256 (hex) of the token in the emailed link; the token itself is never stored. */
  tokenHash: text('token_hash').primaryKey(),
  /** Set when the email already belongs to a user; otherwise the user is created on verify. */
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  expiresAt: tz('expires_at').notNull(),
  usedAt: tz('used_at'),
  createdAt: tz('created_at').notNull().defaultNow(),
});

export const buildings = pgTable(
  'buildings',
  {
    id: text('id').notNull(),
    version: integer('version').notNull(),
    name: text('name').notNull(),
    json: jsonb('json').notNull(),
    createdAt: tz('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.id, t.version] })],
);

export const weeks = pgTable(
  'weeks',
  {
    /** Week number. */
    id: integer('id').primaryKey(),
    buildingId: text('building_id').notNull(),
    /** Validation replays against this exact building version. */
    buildingVersion: integer('building_version').notNull(),
    startsAt: tz('starts_at').notNull(),
    rankedOpensAt: tz('ranked_opens_at').notNull(),
    rankedClosesAt: tz('ranked_closes_at').notNull(),
    status: weekStatus('status').notNull().default('scheduled'),
  },
  (t) => [
    foreignKey({
      columns: [t.buildingId, t.buildingVersion],
      foreignColumns: [buildings.id, buildings.version],
    }),
  ],
);

const weekRef = (name: string) =>
  integer(name)
    .notNull()
    .references(() => weeks.id);

export const rankedRuns = pgTable(
  'ranked_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: userRef('user_id'),
    weekId: weekRef('week_id'),
    entry: integer('entry').notNull(),
    seed: u32('seed').notNull(),
    status: runStatus('status').notNull().default('started'),
    /** Every stored input as one encodeInputs string; each chunk is merged in tick order. */
    inputs: text('inputs').notNull().default(''),
    lastTick: integer('last_tick').notNull().default(0),
    /** When the last chunk arrived: runs left `started` this long after the window closes are voided. */
    lastChunkAt: tz('last_chunk_at'),
    claimedScore: integer('claimed_score'),
    claimedTicks: integer('claimed_ticks'),
    claimedHash: u32('claimed_hash'),
    score: integer('score'),
    ticks: integer('ticks'),
    clean: boolean('clean'),
    caught: boolean('caught'),
    splits: jsonb('splits'),
    startedAt: tz('started_at').notNull().defaultNow(),
    finishedAt: tz('finished_at'),
    validatedAt: tz('validated_at'),
  },
  (t) => [
    // One shot per account per week (spec "Anti-cheat" 1).
    unique('ranked_runs_user_week_unique').on(t.userId, t.weekId),
    index('ranked_runs_board_idx').on(t.weekId, t.status, t.score.desc(), t.ticks.asc()),
  ],
);

export const practiceBests = pgTable(
  'practice_bests',
  {
    userId: userRef('user_id'),
    weekId: weekRef('week_id'),
    score: integer('score').notNull(),
    ticks: integer('ticks').notNull(),
    inputs: text('inputs').notNull(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.weekId] }),
    index('practice_bests_board_idx').on(t.weekId, t.score.desc()),
  ],
);

/** Stored in both directions. */
export const friendships = pgTable(
  'friendships',
  {
    userId: userRef('user_id'),
    friendId: userRef('friend_id'),
    createdAt: tz('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.friendId] })],
);

export const items = pgTable('items', {
  /** Slug, e.g. `mask-fox`. */
  id: text('id').primaryKey(),
  kind: itemKind('kind').notNull(),
  name: text('name').notNull(),
  /** Null when the item is Loot-only. */
  priceCents: integer('price_cents'),
  /** Null when the item is paid-only. */
  lootCost: integer('loot_cost'),
  active: boolean('active').notNull().default(true),
});

const itemRef = (name: string) =>
  text(name)
    .notNull()
    .references(() => items.id);

export const packItems = pgTable(
  'pack_items',
  { packId: itemRef('pack_id'), itemId: itemRef('item_id') },
  (t) => [primaryKey({ columns: [t.packId, t.itemId] })],
);

export const inventory = pgTable(
  'inventory',
  {
    userId: userRef('user_id'),
    itemId: itemRef('item_id'),
    source: inventorySource('source').notNull(),
    acquiredAt: tz('acquired_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] })],
);

export const equipped = pgTable(
  'equipped',
  {
    userId: userRef('user_id'),
    slot: equipSlot('slot').notNull(),
    itemId: itemRef('item_id'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.slot] })],
);

export const purchases = pgTable('purchases', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Not cascaded: purchase records outlive accounts (guests cannot buy, so merges never hit this).
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  provider: text('provider').notNull(),
  /** Stripe Checkout session id etc.; unique so webhooks are idempotent. */
  providerRef: text('provider_ref').notNull().unique('purchases_provider_ref_unique'),
  itemId: itemRef('item_id'),
  amountCents: integer('amount_cents').notNull(),
  currency: text('currency').notNull(),
  status: text('status').notNull(),
  createdAt: tz('created_at').notNull().defaultNow(),
});

export const rewardClaims = pgTable(
  'reward_claims',
  {
    userId: userRef('user_id'),
    day: date('day', { mode: 'string' }).notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** Daily Loot earning counters (UTC day): only the first 10 dry runs a day pay out. */
export const lootDays = pgTable(
  'loot_days',
  {
    userId: userRef('user_id'),
    day: date('day', { mode: 'string' }).notNull(),
    dryRuns: integer('dry_runs').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** Every table, children first, for test truncation. */
export const ALL_TABLES = sql.raw(
  [
    'loot_days',
    'reward_claims',
    'purchases',
    'equipped',
    'inventory',
    'pack_items',
    'items',
    'friendships',
    'practice_bests',
    'ranked_runs',
    'weeks',
    'buildings',
    'magic_links',
    'users',
  ].join(', '),
);
