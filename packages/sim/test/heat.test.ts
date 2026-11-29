import { describe, expect, it } from 'vitest';
import {
  HEAT_ALERT_INTERVAL_TICKS,
  HEAT_CAMERA_ALARM,
  HEAT_DRILL,
  HEAT_GUARD_ALERT,
  HEAT_MAX,
} from '../src/constants';
import { addHeat, cameraAlarmHeat, drillHeat, guardAlertHeat, updateHeat } from '../src/heat';
import { GuardMode, type SimEvent } from '../src/types';
import { OPEN_ROOM, guardAt, guardRun } from './helpers';

const twoGuards = () =>
  guardRun(OPEN_ROOM, [
    { id: 'a', floor: 0, patrol: [[2, 2]], facing: 0 },
    { id: 'b', floor: 0, patrol: [[8, 2]], facing: 0 },
  ]);

describe('addHeat', () => {
  it('adds, caps at HEAT_MAX and reports the real change', () => {
    const s = twoGuards();
    const events: SimEvent[] = [];
    addHeat(s, 30, events);
    s.heat = 90;
    addHeat(s, 25, events);
    addHeat(s, 5, events); // already full: no event
    expect(s.heat).toBe(HEAT_MAX);
    expect(events).toEqual([
      { type: 'heat', heat: 30, delta: 30 },
      { type: 'heat', heat: 100, delta: 10 },
    ]);
  });
});

describe('one-off increments', () => {
  it('guard ALERT adds Heat once per guard and clears clean', () => {
    const s = twoGuards();
    const events: SimEvent[] = [];
    guardAlertHeat(s, 0, events);
    guardAlertHeat(s, 0, events);
    expect(s.heat).toBe(HEAT_GUARD_ALERT);
    expect(s.clean).toBe(false);
    expect(guardAt(s, 0).alertHeatAdded).toBe(true);
    guardAlertHeat(s, 1, events);
    expect(s.heat).toBe(2 * HEAT_GUARD_ALERT);
    expect(events).toHaveLength(2);
  });

  it('camera alarm adds 25 every time and clears clean', () => {
    const s = twoGuards();
    const events: SimEvent[] = [];
    cameraAlarmHeat(s, events);
    cameraAlarmHeat(s, events);
    expect(s.heat).toBe(2 * HEAT_CAMERA_ALARM);
    expect(s.clean).toBe(false);
  });

  it('drill adds 30 and keeps clean', () => {
    const s = twoGuards();
    drillHeat(s, []);
    expect(s.heat).toBe(HEAT_DRILL);
    expect(s.clean).toBe(true);
  });
});

describe('updateHeat', () => {
  it('adds 2 per 30 consecutive ticks while any guard is ALERT', () => {
    const s = twoGuards();
    guardAt(s, 1).mode = GuardMode.Alert;
    const events: SimEvent[] = [];
    for (let t = 1; t < HEAT_ALERT_INTERVAL_TICKS; t++) updateHeat(s, events);
    expect(s.heat).toBe(0);
    updateHeat(s, events);
    expect(s.heat).toBe(2);
    for (let t = 0; t < 2 * HEAT_ALERT_INTERVAL_TICKS; t++) updateHeat(s, events);
    expect(s.heat).toBe(6);
    expect(events).toEqual([
      { type: 'heat', heat: 2, delta: 2 },
      { type: 'heat', heat: 4, delta: 2 },
      { type: 'heat', heat: 6, delta: 2 },
    ]);
  });

  it('restarts the count when no guard is ALERT, and never touches clean', () => {
    const s = twoGuards();
    const g = guardAt(s, 0);
    g.mode = GuardMode.Alert;
    for (let t = 0; t < 20; t++) updateHeat(s, []);
    g.mode = GuardMode.Search;
    updateHeat(s, []);
    expect(s.heatTicks).toBe(0);
    g.mode = GuardMode.Alert;
    for (let t = 0; t < 20; t++) updateHeat(s, []);
    expect(s.heat).toBe(0);
    expect(s.clean).toBe(true);
  });
});
