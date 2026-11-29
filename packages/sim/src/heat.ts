// Heat and the clean flag (docs/spec-sim.md, Heat).
// Heat is 0–HEAT_MAX. One-off increments are applied by the system that causes them (camera alarm,
// guard ALERT, drill start); updateHeat runs in the heat phase of step for the ongoing increment.
// clean = no guard ALERT and no camera alarm in the whole run; the drill does not affect it.
// The Heat ≥ HEAT_POLICE_EARLY police-clock trigger lives with the police clock (T09).
import {
  HEAT_ALERT_INTERVAL_TICKS,
  HEAT_ALERT_ONGOING,
  HEAT_CAMERA_ALARM,
  HEAT_DRILL,
  HEAT_GUARD_ALERT,
  HEAT_MAX,
} from './constants';
import { GuardMode, type RunState, type SimEvent } from './types';

/** Add Heat, capped at HEAT_MAX. Pushes a heat event with the real change, if there was one. */
export function addHeat(s: RunState, delta: number, events: SimEvent[]): void {
  const next = Math.max(0, Math.min(HEAT_MAX, s.heat + delta));
  const change = next - s.heat;
  if (change === 0) return;
  s.heat = next;
  events.push({ type: 'heat', heat: next, delta: change });
}

/** A guard went ALERT: the run is no longer clean, and Heat +HEAT_GUARD_ALERT once per guard. */
export function guardAlertHeat(s: RunState, guard: number, events: SimEvent[]): void {
  s.clean = false;
  const g = s.guards[guard];
  if (g === undefined || g.alertHeatAdded) return;
  g.alertHeatAdded = true;
  addHeat(s, HEAT_GUARD_ALERT, events);
}

/** A camera alarm: the run is no longer clean, and Heat +HEAT_CAMERA_ALARM. */
export function cameraAlarmHeat(s: RunState, events: SimEvent[]): void {
  s.clean = false;
  addHeat(s, HEAT_CAMERA_ALARM, events);
}

/** The drill started (called by the vault in T09). Does not affect clean. */
export function drillHeat(s: RunState, events: SimEvent[]): void {
  addHeat(s, HEAT_DRILL, events);
}

/**
 * Heat phase of step: +HEAT_ALERT_ONGOING for every HEAT_ALERT_INTERVAL_TICKS consecutive ticks
 * in which at least one guard is ALERT. The count restarts once no guard is ALERT.
 */
export function updateHeat(s: RunState, events: SimEvent[]): void {
  if (!s.guards.some((g) => g.mode === GuardMode.Alert)) {
    s.heatTicks = 0;
    return;
  }
  s.heatTicks += 1;
  if (s.heatTicks < HEAT_ALERT_INTERVAL_TICKS) return;
  s.heatTicks = 0;
  addHeat(s, HEAT_ALERT_ONGOING, events);
}
