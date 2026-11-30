// The four phases of a run, measured from the sim's split ticks. The client's results, debrief
// and share card and the server's weekly medians (GET /results) all count phases this way.

/** The sim's split ticks (structurally the same as SplitsJson and the sim's Splits). */
export interface SplitTicks {
  vaultReached: number | null;
  vaultOpen: number | null;
  lastLoot: number | null;
  end: number | null;
}

export type PhaseName = 'infiltrate' | 'crack' | 'loot' | 'getaway';
export const PHASES: readonly PhaseName[] = ['infiltrate', 'crack', 'loot', 'getaway'];

/** Ticks spent in each phase; null when the run never got there. */
export type PhaseTicks = Record<PhaseName, number | null>;

/**
 * infiltrate = start → vault reached, crack = → vault open, loot = → last pickup after the vault
 * opened (or vault open if nothing was taken after it), getaway = → end. Loot picked up before
 * the vault opened does not start a loot phase.
 */
export function phaseTicks(s: SplitTicks): PhaseTicks {
  const span = (from: number | null, to: number | null): number | null =>
    from === null || to === null ? null : Math.max(0, to - from);
  const lootEnd =
    s.lastLoot !== null && s.vaultOpen !== null && s.lastLoot > s.vaultOpen
      ? s.lastLoot
      : s.vaultOpen;
  return {
    infiltrate: span(0, s.vaultReached),
    crack: span(s.vaultReached, s.vaultOpen),
    loot: span(s.vaultOpen, lootEnd),
    getaway: span(lootEnd, s.end),
  };
}
