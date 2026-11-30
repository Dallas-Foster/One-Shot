// T17: phase lengths from splits, and the friend request schema.
import { describe, expect, it } from 'vitest';
import { AddFriendRequest, PHASES, phaseTicks } from '../src/index';

describe('phaseTicks', () => {
  it('splits a full run into four phases', () => {
    const p = phaseTicks({ vaultReached: 1200, vaultOpen: 1560, lastLoot: 2100, end: 2850 });
    expect(p).toEqual({ infiltrate: 1200, crack: 360, loot: 540, getaway: 750 });
    expect(PHASES.map((k) => p[k])).toEqual([1200, 360, 540, 750]);
  });

  it('counts the loot phase as zero when nothing was taken after the vault opened', () => {
    const p = phaseTicks({ vaultReached: 100, vaultOpen: 200, lastLoot: 150, end: 500 });
    expect(p).toEqual({ infiltrate: 100, crack: 100, loot: 0, getaway: 300 });
  });

  it('times a run that skipped the vault: in to the last bag, then out', () => {
    expect(phaseTicks({ vaultReached: null, vaultOpen: null, lastLoot: 90, end: 400 })).toEqual({
      infiltrate: 90,
      crack: null,
      loot: null,
      getaway: 310,
    });
    expect(phaseTicks({ vaultReached: null, vaultOpen: null, lastLoot: null, end: 250 })).toEqual({
      infiltrate: 250,
      crack: null,
      loot: null,
      getaway: null,
    });
  });

  it('counts time at a lock that never opened as crack', () => {
    // Caught at the lock.
    expect(phaseTicks({ vaultReached: 300, vaultOpen: null, lastLoot: null, end: 600 })).toEqual({
      infiltrate: 300,
      crack: 300,
      loot: null,
      getaway: null,
    });
    // Bags taken on the way in, then caught at the lock.
    expect(phaseTicks({ vaultReached: 300, vaultOpen: null, lastLoot: 120, end: 600 })).toEqual({
      infiltrate: 300,
      crack: 300,
      loot: null,
      getaway: null,
    });
    // Gave up on the lock, bagged loot elsewhere and left.
    expect(phaseTicks({ vaultReached: 300, vaultOpen: null, lastLoot: 500, end: 800 })).toEqual({
      infiltrate: 300,
      crack: 200,
      loot: null,
      getaway: 300,
    });
  });

  it('always adds up to the run, and is all null before it ends', () => {
    const cases = [
      { vaultReached: 1200, vaultOpen: 1560, lastLoot: 2100, end: 2850 },
      { vaultReached: null, vaultOpen: null, lastLoot: 90, end: 400 },
      { vaultReached: 300, vaultOpen: null, lastLoot: 500, end: 800 },
      { vaultReached: 300, vaultOpen: 900, lastLoot: 120, end: 1000 },
    ];
    for (const c of cases) {
      const total = PHASES.reduce((n, k) => n + (phaseTicks(c)[k] ?? 0), 0);
      expect(total).toBe(c.end);
    }
    const open = { vaultReached: null, vaultOpen: null, lastLoot: null, end: null };
    expect(PHASES.map((k) => phaseTicks(open)[k])).toEqual([null, null, null, null]);
  });
});

describe('AddFriendRequest', () => {
  it('tidies a pasted code', () => {
    expect(AddFriendRequest.parse({ code: ' ab3-kq7 ' }).code).toBe('AB3KQ7');
    expect(AddFriendRequest.parse({ code: 'ab3 kq7' }).code).toBe('AB3KQ7');
  });

  it('refuses codes outside the alphabet', () => {
    expect(AddFriendRequest.safeParse({ code: 'AB01CD' }).success).toBe(false);
    expect(AddFriendRequest.safeParse({ code: 'ABC' }).success).toBe(false);
  });
});
