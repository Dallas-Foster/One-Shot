// Board queries (docs/spec-server.md GET /boards/:weekId): top 10 plus the 5 above and below
// the caller. Ranked boards show validated shots only (anti-cheat 3); practice boards show
// practice bests, guests included, and never mix into ranked ones (anti-cheat 5).
// Order: score desc, ticks asc (sim compareRuns). Equal score and ticks share a rank.
import { sql, type SQL } from 'drizzle-orm';
import type { BoardEntry, BoardKind } from '@one-job/shared';
import type { DbOrTx } from '../db/client';

export const TOP_N = 100;
export const AROUND_N = 5;

export interface BoardSpec {
  weekId: number;
  board: BoardKind;
  /** Only the caller and their friends. */
  friendsOf?: string;
}

export interface BoardRows {
  total: number;
  top: BoardEntry[];
  around: BoardEntry[];
  me: BoardEntry | null;
}

/** The (user_id, score, ticks) rows a board ranks. */
function source(spec: BoardSpec): SQL {
  const base =
    spec.board === 'ranked'
      ? sql`SELECT user_id, score, ticks FROM ranked_runs
            WHERE week_id = ${spec.weekId} AND status = 'validated'`
      : sql`SELECT user_id, score, ticks FROM practice_bests WHERE week_id = ${spec.weekId}`;
  if (spec.friendsOf === undefined) return base;
  return sql`${base} AND (user_id = ${spec.friendsOf} OR user_id IN
    (SELECT friend_id FROM friendships WHERE user_id = ${spec.friendsOf}))`;
}

type Row = {
  user_id: string;
  score: number;
  ticks: number;
  rank: number | string;
  pos: number | string;
  display_name: string;
  is_founder: boolean;
  mask: string | null;
};

/**
 * Loads a board. With `caller` set, `me` is the caller's row and `around` the window of up to
 * AROUND_N rows either side of it (empty when the caller is not on the board).
 */
export async function loadBoard(
  db: DbOrTx,
  spec: BoardSpec,
  caller: string | null,
  withAround: boolean,
): Promise<BoardRows> {
  const me = caller ?? '00000000-0000-0000-0000-000000000000';
  const result = await db.execute<Row>(sql`
    WITH board AS (${source(spec)}),
    ranked AS (
      SELECT user_id, score, ticks,
             RANK() OVER (ORDER BY score DESC, ticks ASC) AS rank,
             ROW_NUMBER() OVER (ORDER BY score DESC, ticks ASC, user_id) AS pos
      FROM board
    ),
    mine AS (SELECT pos FROM ranked WHERE user_id = ${me})
    SELECT r.user_id, r.score, r.ticks, r.rank, r.pos,
           u.display_name, u.is_founder, e.item_id AS mask
    FROM ranked r
    JOIN users u ON u.id = r.user_id
    LEFT JOIN equipped e ON e.user_id = r.user_id AND e.slot = 'mask'
    WHERE r.pos <= ${TOP_N}
       OR r.user_id = ${me}
       OR (${withAround} AND r.pos BETWEEN (SELECT pos FROM mine) - ${AROUND_N}
                                       AND (SELECT pos FROM mine) + ${AROUND_N})
    ORDER BY r.pos`);
  const [counted] = await db.execute<{ n: number | string }>(
    sql`SELECT count(*) AS n FROM (${source(spec)}) AS board`,
  );

  const rows = [...result];
  const entry = (r: Row): BoardEntry => ({
    rank: Number(r.rank),
    displayName: r.display_name,
    score: r.score,
    ticks: r.ticks,
    isFounder: r.is_founder,
    mask: r.mask,
    me: r.user_id === caller,
  });
  const mine = rows.find((r) => r.user_id === caller);
  const myPos = mine === undefined ? 0 : Number(mine.pos);
  return {
    total: Number(counted?.n ?? 0),
    top: rows.filter((r) => Number(r.pos) <= TOP_N).map(entry),
    around:
      withAround && mine !== undefined
        ? rows.filter((r) => Math.abs(Number(r.pos) - myPos) <= AROUND_N).map(entry)
        : [],
    me: mine === undefined ? null : entry(mine),
  };
}

/** 1 + the practice bests this week that beat (score, ticks). */
export async function practiceRank(
  db: DbOrTx,
  weekId: number,
  score: number,
  ticks: number,
): Promise<number> {
  const [row] = await db.execute<{ n: number | string }>(sql`
    SELECT count(*) AS n FROM practice_bests
    WHERE week_id = ${weekId} AND (score > ${score} OR (score = ${score} AND ticks < ${ticks}))`);
  return Number(row?.n ?? 0) + 1;
}

/** This week's best practice score, if any. */
export async function practiceTop(
  db: DbOrTx,
  weekId: number,
): Promise<{ score: number; ticks: number } | undefined> {
  const [row] = await db.execute<{ score: number; ticks: number }>(sql`
    SELECT score, ticks FROM practice_bests WHERE week_id = ${weekId}
    ORDER BY score DESC, ticks ASC LIMIT 1`);
  return row;
}
