// Ranked runs, dry runs, boards and results (T16; docs/spec-server.md "API endpoints").
// Re-exported by schemas.ts, which stays the one place API shapes come from (CLAUDE.md rule 7).
import { z } from 'zod';

const int = z.number().int();
const nat = int.nonnegative();

/** The sim's tick cap (packages/sim MAX_TICKS; the server checks the two agree). */
export const RUN_MAX_TICKS = 18_000;
/** Longest encoded input log: 18,000 ticks that all differ is about 144K base64 characters. */
export const MAX_ENCODED_INPUTS = 200_000;
/** Longest single chunk. The client sends one every 2 s (60 ticks), so this is generous. */
export const MAX_CHUNK_INPUTS = 65_536;

const tick = nat.max(RUN_MAX_TICKS);
const u32 = nat.max(0xffff_ffff);
const uuid = z.uuid();
const weekId = int.positive();

/** encodeInputs output (base64). The server decodes it strictly before trusting it. */
export const EncodedInputs = z
  .string()
  .max(MAX_ENCODED_INPUTS)
  .regex(/^[A-Za-z0-9+/]*={0,2}$/, 'not base64');

export const LossReason = z.enum(['caught', 'clean-missed']);

/** The sim's Splits (ticks, money left in the vault in $1,000s, reason for any loss). */
export const SplitsJson = z.object({
  vaultReached: tick.nullable(),
  vaultOpen: tick.nullable(),
  lastLoot: tick.nullable(),
  end: tick.nullable(),
  leftInVault: nat,
  lossReason: LossReason.nullable(),
});
export type SplitsJson = z.infer<typeof SplitsJson>;

export const RankedRunStatus = z.enum(['started', 'finished', 'validated', 'rejected', 'voided']);
export type RankedRunStatus = z.infer<typeof RankedRunStatus>;

// --- Ranked lifecycle --------------------------------------------------------------------

/** POST /runs/ranked/start. Signed-in only, inside the ranked window. Spends the shot. */
export const RankedStartRequest = z.object({ entry: nat.max(255) });
export type RankedStartRequest = z.infer<typeof RankedStartRequest>;

/**
 * Everything the client needs to run the shot: createRun(building, { seed, entry,
 * unlockedFloors, mode: 'ranked' }) with the building from GET /building/:weekId.
 */
export const RankedRunInfo = z.object({
  runId: uuid,
  weekId,
  entry: nat,
  seed: u32,
  unlockedFloors: int.positive(),
  buildingId: z.string(),
  buildingVersion: int.positive(),
});
export type RankedRunInfo = z.infer<typeof RankedRunInfo>;

export const RankedStartResponse = RankedRunInfo;
export type RankedStartResponse = RankedRunInfo;

/** Route parameter for /runs/ranked/:id/*. */
export const RankedRunParams = z.object({ id: uuid });
export type RankedRunParams = z.infer<typeof RankedRunParams>;

/**
 * POST /runs/ranked/:id/chunk: the inputs for ticks fromTick, fromTick + 1, … encoded with
 * encodeInputs. fromTick must equal the stored lastTick: a gap or an overlap is refused with
 * 409 `out_of_order` (GET /runs/ranked/active tells the client where the server is).
 */
export const ChunkRequest = z.object({
  fromTick: tick,
  inputs: EncodedInputs.min(4).max(MAX_CHUNK_INPUTS),
});
export type ChunkRequest = z.infer<typeof ChunkRequest>;

/** Inputs stored so far: the next chunk starts at this tick. */
export const ChunkResponse = z.object({ lastTick: tick });
export type ChunkResponse = z.infer<typeof ChunkResponse>;

/** GET /runs/ranked/active: a started, unfinished shot to resume, with every stored input. */
export const ActiveRunResponse = z.object({
  run: RankedRunInfo.extend({
    /** All stored inputs as one encodeInputs string ('' before the first chunk). */
    inputs: z.string().max(MAX_ENCODED_INPUTS),
    lastTick: tick,
    startedAt: z.iso.datetime(),
  }).nullable(),
});
export type ActiveRunResponse = z.infer<typeof ActiveRunResponse>;

/** POST /runs/ranked/:id/finish: what the client's sim says happened. */
export const FinishRequest = z.object({
  score: nat,
  ticks: tick.min(1),
  /** hash(state) after the last tick, as an unsigned 32-bit integer. */
  hash: u32,
});
export type FinishRequest = z.infer<typeof FinishRequest>;

export const FinishResponse = z.object({
  runId: uuid,
  status: RankedRunStatus,
  /** Where the claimed score would sit among validated runs this week (labelled provisional). */
  provisionalRank: int.positive(),
  /** Ranked shots this week, voided runs excluded ("#312 of 18,402"). */
  crews: nat,
});
export type FinishResponse = z.infer<typeof FinishResponse>;

// --- Dry runs ----------------------------------------------------------------------------

/**
 * POST /runs/dry. `unlockedFloors` and `getawayOpen` are what GET /building/:weekId served
 * when the run began; the server rebuilds that building to re-simulate the run.
 */
export const DryRunRequest = z.object({
  weekId,
  entry: nat.max(255),
  seed: u32,
  unlockedFloors: int.positive(),
  getawayOpen: z.boolean(),
  score: nat,
  ticks: tick.min(1),
  inputs: EncodedInputs.min(4),
});
export type DryRunRequest = z.infer<typeof DryRunRequest>;

export const ScoreTicks = z.object({ score: nat, ticks: tick });
export type ScoreTicks = z.infer<typeof ScoreTicks>;

export const DryRunResponse = z.object({
  /** True when this run became the practice best. */
  improved: z.boolean(),
  /** True when the server re-simulated the run (only when it would top the practice board). */
  verified: z.boolean(),
  best: ScoreTicks,
  /** Rank of the practice best on this week's practice board. */
  rank: int.positive(),
  /** Loot this run earned (0 once today's first 10 dry runs have been paid). */
  lootEarned: nat,
});
export type DryRunResponse = z.infer<typeof DryRunResponse>;

// --- Boards ------------------------------------------------------------------------------

/**
 * Who is on the board: everyone (`global`), you and your friends (`friends`), or everyone's
 * practice bests (`practice`, shorthand for global + board=practice).
 */
export const BoardScope = z.enum(['global', 'friends', 'practice']);
export type BoardScope = z.infer<typeof BoardScope>;

/** Which scores: validated ranked shots or dry-run practice bests. */
export const BoardKind = z.enum(['ranked', 'practice']);
export type BoardKind = z.infer<typeof BoardKind>;

/**
 * GET /boards/:weekId query. `board` defaults to ranked for global and to practice for friends
 * (the week screen's friends practice board); pass board=ranked for friends' ranked shots.
 */
export const BoardQuery = z.object({
  scope: BoardScope.default('global'),
  board: BoardKind.optional(),
  around: z.literal('me').optional(),
});
export type BoardQuery = z.infer<typeof BoardQuery>;

export const BoardEntry = z.object({
  /** Equal score and ticks share a rank. */
  rank: int.positive(),
  displayName: z.string(),
  score: nat,
  ticks: tick,
  isFounder: z.boolean(),
  /** Equipped mask item id. */
  mask: z.string().nullable(),
  /** The caller's own row. */
  me: z.boolean(),
});
export type BoardEntry = z.infer<typeof BoardEntry>;

export const BoardResponse = z.object({
  weekId,
  scope: z.enum(['global', 'friends']),
  board: BoardKind,
  total: nat,
  /** The top 10. */
  top: z.array(BoardEntry),
  /** With around=me: up to 5 above the caller, the caller, up to 5 below. May overlap `top`. */
  around: z.array(BoardEntry),
  /** The caller's row, when they are on this board. */
  me: BoardEntry.nullable(),
});
export type BoardResponse = z.infer<typeof BoardResponse>;

// --- Results -----------------------------------------------------------------------------

/** Another player's validated run, for the debrief's "you vs the player above vs #1". */
export const Rival = z.object({
  displayName: z.string(),
  rank: int.positive(),
  score: nat,
  ticks: tick,
  splits: SplitsJson,
});
export type Rival = z.infer<typeof Rival>;

/**
 * The week's median ticks per phase over validated runs that reached it (phases.ts phaseTicks);
 * null while no validated run has. The share card colours each phase against these.
 */
export const PhaseMedians = z.object({
  infiltrate: tick.nullable(),
  crack: tick.nullable(),
  loot: tick.nullable(),
  getaway: tick.nullable(),
});
export type PhaseMedians = z.infer<typeof PhaseMedians>;

/** GET /results/:weekId/me. 404 when the caller took no shot that week. */
export const ResultsResponse = z.object({
  weekId,
  runId: uuid,
  status: RankedRunStatus,
  /** The week is ranked: ranks will not change any more. */
  final: z.boolean(),
  claimedScore: nat.nullable(),
  /** Claimed ticks (null before the run finished). */
  claimedTicks: tick.nullable(),
  /** Where the claim sits among validated runs: shown while the run awaits validation. */
  provisionalRank: int.positive().nullable(),
  /** Ranked shots this week, voided runs excluded ("#312 of 18,402"). */
  crews: nat,
  medians: PhaseMedians,
  /** Set once the run is validated. */
  result: z
    .object({
      score: nat,
      ticks: tick,
      clean: z.boolean(),
      caught: z.boolean(),
      splits: SplitsJson,
      rank: int.positive(),
      /** Validated runs this week. */
      of: nat,
    })
    .nullable(),
  /** The nearest validated run ranked above yours; null when you are #1 or not validated. */
  above: Rival.nullable(),
  /** #1 this week; null when that is you or you are not validated. */
  top: Rival.nullable(),
});
export type ResultsResponse = z.infer<typeof ResultsResponse>;
