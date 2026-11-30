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
 * The phases of a finished run always add up to its length.
 *
 * Vault opened: infiltrate = start → vault reached, crack = → vault open, loot = → last pickup
 * after the vault opened (or vault open if nothing was taken after it), getaway = → end. Loot
 * picked up before the vault opened does not start a loot phase.
 *
 * Vault never opened (no loot phase): infiltrate = start → vault reached, or → the last pickup if
 * the vault was never reached, or → end; crack = vault reached → the last pickup after it, or →
 * end (time spent at the lock and after it); getaway = last pickup → end, once that pickup came
 * after reaching the vault (or the vault was never reached).
 */
export function phaseTicks(s: SplitTicks): PhaseTicks {
  const span = (from: number | null, to: number | null): number | null =>
    from === null || to === null ? null : Math.max(0, to - from);
  const { vaultReached: reached, vaultOpen: opened, lastLoot: last, end } = s;
  if (opened !== null) {
    const lootEnd = last !== null && last > opened ? last : opened;
    return {
      infiltrate: span(0, reached),
      crack: span(reached, opened),
      loot: span(opened, lootEnd),
      getaway: span(lootEnd, end),
    };
  }
  const lastAfter = last !== null && (reached === null || last > reached) ? last : null;
  return {
    infiltrate: span(0, reached ?? last ?? end),
    crack: reached === null ? null : span(reached, lastAfter ?? end),
    loot: null,
    getaway: lastAfter === null ? null : span(lastAfter, end),
  };
}
