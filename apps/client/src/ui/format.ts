// Formatting shared by the HUD, the screens and the end-of-run overlay. Money (loot, carried,
// left in the vault) is in thousands of dollars; scores are whole dollars (packages/sim scoring.ts).
import {
  MAX_TICKS,
  RunStatus,
  TICK_HZ,
  moneyKept,
  scoreFor,
  timeLeft,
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

/** A score in whole dollars: 504000 → "$504,000". */
export function formatScore(dollars: number): string {
  return `$${Math.trunc(dollars).toLocaleString('en-US')}`;
}

/** Share of the money a run of `ticks` keeps, to a tenth of a percent: "70%", "96.5%". */
export function timeShare(ticks: number): string {
  const tenths = Math.trunc((timeLeft(ticks) * 1000) / MAX_TICKS);
  const rest = tenths % 10;
  return `${Math.trunc(tenths / 10)}${rest === 0 ? '' : `.${rest}`}%`;
}

/** How a score was made: "$864,000 kept × 70% for 3:00". Empty when nothing was kept. */
export function scoreBreakdown(
  carried: number,
  status: RunStatusCode,
  clean: boolean,
  ticks: number,
): string {
  const kept = moneyKept(carried, status, clean);
  if (kept === 0) return '';
  return `${formatScore(kept)} kept × ${timeShare(ticks)} for ${formatClock(ticks)}`;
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
