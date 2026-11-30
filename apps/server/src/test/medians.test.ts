// T17: GET /results/:weekId/me carries the week's phase medians, the crew count and a
// provisional rank. The SQL medians must agree with phaseTicks in packages/shared.
import { describe, expect, it } from 'vitest';
import { PHASES, ResultsResponse, phaseTicks, type SplitsJson } from '@one-job/shared';
import { createGuest } from '../auth/users';
import { rankedRuns } from '../db/schema';
import { phaseMedians } from '../runs/medians';
import { useTestApp } from './helpers';
import { player, seedTinyWeek } from './ranked-helpers';

const t = useTestApp();

const split = (
  vaultReached: number | null,
  vaultOpen: number | null,
  lastLoot: number | null,
  end: number,
  leftInVault = 0,
): SplitsJson => ({
  vaultReached,
  vaultOpen,
  lastLoot,
  end,
  leftInVault,
  lossReason: null,
});

const SPLITS: SplitsJson[] = [
  split(1000, 1300, 1700, 2500),
  split(900, 1400, 1350, 2000), // loot only before the vault opened: loot phase 0
  split(1200, 1500, 1900, 3100),
  split(800, null, 500, 1600), // caught at the lock: crack runs to the end
  split(null, null, null, 700), // caught early: all infiltrate
  split(null, null, 400, 1100), // skipped the vault: infiltrate to the last bag, then getaway
  split(600, null, 900, 1500), // gave up on the lock, bagged loot elsewhere and left
];

/** Median as percentile_cont does it: the middle value, or the mean of the middle two. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.trunc(v.length / 2);
  return v.length % 2 === 1 ? (v[mid] ?? 0) : Math.round(((v[mid - 1] ?? 0) + (v[mid] ?? 0)) / 2);
}

async function validated(splits: SplitsJson, score = 500) {
  const u = await createGuest(t.db);
  await t.db.insert(rankedRuns).values({
    userId: u.id,
    weekId: 1,
    entry: 0,
    seed: 1,
    status: 'validated',
    score,
    ticks: splits.end ?? 1,
    clean: true,
    caught: false,
    splits,
  });
}

describe('phase medians', () => {
  it('match phaseTicks over validated runs, skipping phases a run never reached', async () => {
    await seedTinyWeek(t);
    expect(await phaseMedians(t.db, 1)).toEqual({
      infiltrate: null,
      crack: null,
      loot: null,
      getaway: null,
    });
    for (const s of SPLITS) await validated(s);
    const expected = Object.fromEntries(
      PHASES.map((p) => [
        p,
        median(SPLITS.map((s) => phaseTicks(s)[p]).filter((v): v is number => v !== null)),
      ]),
    );
    expect(await phaseMedians(t.db, 1)).toEqual(expected);
    expect(expected).toEqual({ infiltrate: 800, crack: 300, loot: 400, getaway: 700 });
  });

  it('come with crews and a provisional rank on /results while a run awaits validation', async () => {
    await seedTinyWeek(t);
    await validated(SPLITS[0] as SplitsJson, 2000);
    await validated(SPLITS[2] as SplitsJson, 400);
    const me = await player(t, 'wait@example.com');
    await t.db.insert(rankedRuns).values({
      userId: me.user.id,
      weekId: 1,
      entry: 0,
      seed: 1,
      status: 'finished',
      claimedScore: 900,
      claimedTicks: 2400,
      claimedHash: 1,
    });
    const r = ResultsResponse.parse((await me.get('/results/1/me')).json());
    expect(r).toMatchObject({
      status: 'finished',
      claimedScore: 900,
      claimedTicks: 2400,
      provisionalRank: 2,
      crews: 3,
      result: null,
    });
    expect(r.medians.infiltrate).toBe(1100);
  });
});
