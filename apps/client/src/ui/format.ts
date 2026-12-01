// Formatting shared by the HUD, the screens and the end-of-run overlay. Money (loot, carried,
// left in the vault) is in thousands of dollars; scores are points (packages/sim scoring.ts:
// dollars kept × the speed multiplier).
import {
  RunStatus,
  TICK_HZ,
  moneyKept,
  scoreFor,
  speedMultiplier,
  type RunStatusCode,
  type RunView,
} from '@one-job/sim';

export const GADGET_NAMES: readonly string[] = ['none', 'Decoy', 'EMP', 'Smoke', 'Cutter'];

/** 850 → "$850K", 4180 → "$4.18M", 1045 → "$1.05M" (half up, in integers: no float drift). */
export function formatMoney(thousands: number): string {
  if (thousands < 1000) return `$${thousands}K`;
  const tenK = Math.round(thousands / 10); // $10K steps = hundredths of a million
  return `$${Math.trunc(tenK / 100)}.${String(tenK % 100).padStart(2, '0')}M`;
}

/** A score in points: 1224000 → "1,224,000 pts". */
export function formatScore(points: number): string {
  return `${Math.trunc(points).toLocaleString('en-US')} pts`;
}

/** Whole dollars: 720000 → "$720,000". */
export function formatDollars(dollars: number): string {
  return `$${Math.trunc(dollars).toLocaleString('en-US')}`;
}

/** The speed multiplier (hundredths of a percent, e.g. 17000) as "×1.70", truncated. */
export function formatMultiplier(hundredthsPct: number): string {
  const h = Math.trunc(hundredthsPct / 100);
  return `×${Math.trunc(h / 100)}.${String(h % 100).padStart(2, '0')}`;
}

/**
 * How a score was made: "$864,000 kept ×1.70 speed (3:00)", or for a catch "$500,000 kept, no
 * speed bonus when caught". Empty when nothing was kept.
 */
export function scoreBreakdown(
  carried: number,
  status: RunStatusCode,
  clean: boolean,
  ticks: number,
): string {
  const kept = moneyKept(carried, status, clean);
  if (kept === 0) return '';
  if (status !== RunStatus.Escaped) {
    return `${formatDollars(kept)} kept, no speed bonus when caught`;
  }
  const mult = formatMultiplier(speedMultiplier(status, ticks));
  return `${formatDollars(kept)} kept ${mult} speed (${formatClock(ticks)})`;
}

/** Ticks as m:ss, rounding up so 0:00 means time is up. */
export function formatClock(ticks: number): string {
  const secs = Math.ceil(Math.max(0, ticks) / TICK_HZ);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

/** Title and detail for the end-of-run overlay, or null while running. */
export function resultLines(v: RunView): { title: string; detail: string } | null {
  if (v.status === RunStatus.Running) return null;
  const score = formatScore(scoreFor(v.player.carriedValue, v.status, v.clean, v.tick));
  const time = formatClock(v.tick);
  if (v.status === RunStatus.Escaped) {
    return {
      title: v.clean ? 'ESCAPED · Clean getaway' : 'ESCAPED',
      detail: `${score} in ${time}`,
    };
  }
  return { title: 'CAUGHT', detail: `Kept ${score} after ${time}` };
}
