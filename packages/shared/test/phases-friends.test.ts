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

  it('leaves unreached phases null', () => {
    expect(phaseTicks({ vaultReached: null, vaultOpen: null, lastLoot: 90, end: 400 })).toEqual({
      infiltrate: null,
      crack: null,
      loot: null,
      getaway: null,
    });
    expect(phaseTicks({ vaultReached: 300, vaultOpen: null, lastLoot: null, end: 600 })).toEqual({
      infiltrate: 300,
      crack: null,
      loot: null,
      getaway: null,
    });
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
