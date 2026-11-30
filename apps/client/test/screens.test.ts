// T13: what each screen shows, from its pure model function (the DOM renderers just lay it out).
import { describe, expect, it } from 'vitest';
import { DAY_MS, mockWeek, weekStart } from '../src/app/mock-week';
import type { RunResult } from '../src/game/result';
import { debriefModel, debriefTip } from '../src/ui/screens/debrief';
import { entryModel } from '../src/ui/screens/entry';
import { resultsModel, splitLines } from '../src/ui/screens/results';
import { settingsModel } from '../src/ui/screens/settings';
import { titleModel } from '../src/ui/screens/title';
import { weekModel } from '../src/ui/screens/week';
import { building1 } from './helpers';

const base: RunResult = {
  mode: 'dry',
  buildingId: 'building-001',
  buildingName: 'Copperline Savings Bank',
  entry: 0,
  escaped: true,
  clean: true,
  score: 2_400,
  carried: 2_000,
  bags: 3,
  ticks: 30 * 95,
  phases: { infiltrate: 30 * 40, crack: 30 * 12, loot: 30 * 18, getaway: 30 * 25 },
  leftInVault: 0,
  vaultOpened: true,
};
const W = mockWeek();
const MON = weekStart(Date.UTC(2026, 10, 25));

describe('title', () => {
  it("shows this week's #1 take and the crew count", () => {
    expect(titleModel(W)).toEqual({
      top: "This week's #1: $6.02M",
      crews: '18,402 crews have gone in',
    });
  });
});

describe('week', () => {
  it('shows floors with countdowns and no ranked shot before Friday', () => {
    const m = weekModel(building1(), W, MON + DAY_MS + 3_600_000, null); // Tue 01:00
    expect(m.name).toBe('Copperline Savings Bank');
    expect(m.week).toBe('Week 1 · Tue');
    expect(m.floors.map((f) => f.status)).toEqual(['Open', 'Open', 'Opens in 23h 0m']);
    expect(m.unlockedFloors).toBe(2);
    expect(m.best).toBe('No dry runs yet');
    expect(m.ranked).toEqual({ open: false, note: 'Ranked window opens in 2d 23h' });
    expect(m.global).toHaveLength(10);
    expect(m.friends.some((r) => r.you)).toBe(false);
  });

  it('offers the shot Friday to Sunday and puts your best on the friends board', () => {
    const m = weekModel(building1(), W, MON + 5 * DAY_MS, 2_500);
    expect(m.ranked.open).toBe(true);
    expect(m.best).toBe('$2.50M');
    expect(m.friends.find((r) => r.you)).toEqual({
      rank: '#2',
      name: 'You',
      score: '$2.50M',
      you: true,
    });
  });
});

describe('entry select', () => {
  it('lists every entry and locks those on closed floors', () => {
    const b = building1();
    expect(entryModel(b, 1).entries.map((e) => [e.name, e.locked])).toEqual([
      ['Front door', false],
      ['Service door', false],
    ]);
    const upstairs = { ...b, entries: b.entries.map((e, i) => (i === 1 ? { ...e, floor: 1 } : e)) };
    expect(entryModel(upstairs, 1).entries[1]?.locked).toBe(true);
    expect(entryModel(upstairs, 2).entries[1]?.locked).toBe(false);
  });
});

describe('results', () => {
  it('shows a clean escape with the bonus, splits and a new practice best', () => {
    const m = resultsModel(base, 1_800);
    expect(m).toMatchObject({
      heading: 'Escaped',
      money: '$2.40M',
      clean: true,
      detail: '3 bags out, never spotted: +20% Clean bonus',
      best: 'New practice best! (was $1.80M)',
      rookie: false,
    });
    expect(splitLines(base)).toEqual([
      { label: 'Infiltrate', time: '0:40' },
      { label: 'Crack', time: '0:12' },
      { label: 'Loot', time: '0:18' },
      { label: 'Getaway', time: '0:25' },
      { label: 'Total', time: '1:35' },
    ]);
  });

  it('shows a catch and the 25% kept', () => {
    const m = resultsModel({ ...base, escaped: false, clean: false, score: 500 }, 3_000);
    expect(m).toMatchObject({ heading: 'Caught', money: '$500K', clean: false });
    expect(m.detail).toBe('Caught with $2.00M: you keep 25%');
    expect(m.best).toBe('Practice best: $3.00M');
  });

  it('labels the rookie job as an instant practice score', () => {
    const m = resultsModel({ ...base, mode: 'rookie', buildingName: 'Rookie' }, null);
    expect(m.rookie).toBe(true);
    expect(m.best).toBe('Instant practice score');
    expect(m.eyebrow).toBe('Rookie job · practice');
    expect(resultsModel(base, null).best).toBe('Your first practice score this week');
  });

  it('marks unreached phases with a dash', () => {
    const r = { ...base, phases: { infiltrate: null, crack: null, loot: null, getaway: null } };
    expect(
      splitLines(r)
        .slice(0, 4)
        .every((s) => s.time === '—'),
    ).toBe(true);
  });
});

describe('debrief', () => {
  it('gives the dial tip first when the vault stayed shut', () => {
    expect(debriefTip({ ...base, vaultOpened: false, escaped: false })).toContain('dial');
  });

  it('picks the tip from what cost the run', () => {
    expect(debriefTip({ ...base, escaped: false })).toContain('25%');
    expect(debriefTip({ ...base, clean: false })).toContain('Clean bonus');
    expect(debriefTip({ ...base, leftInVault: 750 })).toContain('$750K');
    expect(debriefTip(base)).toContain('faster');
  });

  it('lists each phase with your time and placeholders for the boards', () => {
    const m = debriefModel({ ...base, leftInVault: 1_250 });
    expect(m.phases[0]).toEqual({ label: 'Infiltrate', you: '0:40', above: '—', top: '—' });
    expect(m.left).toBe('$1.25M');
  });
});

describe('settings', () => {
  it('labels the volume and clamps it', () => {
    expect(settingsModel({ volume: 80, bloom: true })).toEqual({
      volume: 80,
      volumeLabel: '80%',
      bloom: true,
    });
    expect(settingsModel({ volume: 0, bloom: false }).volumeLabel).toBe('Muted');
    expect(settingsModel({ volume: 140, bloom: false }).volume).toBe(100);
  });
});
