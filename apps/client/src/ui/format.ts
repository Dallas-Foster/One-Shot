// Formatting shared by the HUD and the end-of-run overlay. Money is in thousands of dollars.
import { RunStatus, TICK_HZ, scoreFor, type RunView } from '@one-job/sim';

export const GADGET_NAMES: readonly string[] = ['none', 'Decoy', 'EMP', 'Smoke', 'Cutter'];

/** 850 → "$850K", 4180 → "$4.18M". */
export function formatMoney(thousands: number): string {
  if (thousands >= 1000) return `$${(thousands / 1000).toFixed(2)}M`;
  return `$${thousands}K`;
}

/** Ticks as m:ss, rounding up so 0:00 means time is up. */
export function formatClock(ticks: number): string {
  const secs = Math.ceil(Math.max(0, ticks) / TICK_HZ);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

/** Title and detail for the end-of-run overlay, or null while running. */
export function resultLines(v: RunView): { title: string; detail: string } | null {
  if (v.status === RunStatus.Running) return null;
  const score = formatMoney(scoreFor(v.player.carriedValue, v.status, v.clean));
  const time = formatClock(v.tick);
  if (v.status === RunStatus.Escaped) {
    return {
      title: v.clean ? 'ESCAPED · Clean getaway' : 'ESCAPED',
      detail: `${score} in ${time}`,
    };
  }
  return { title: 'CAUGHT', detail: `Kept ${score} after ${time}` };
}
