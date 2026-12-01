// T13: what each screen shows, from its pure model function (the DOM renderers just lay it out).
import { describe, expect, it } from 'vitest';
import type { BoardEntry, BoardResponse } from '@one-job/shared';
import { DAY_MS, weekStart } from '../src/app/calendar';
import { offlineWeek, type WeekInfo } from '../src/app/week-data';
import type { RunResult } from '../src/game/result';
import { DEFAULT_KEYS } from '../src/game/keys';
import { debriefModel, debriefTip } from '../src/ui/screens/debrief';
import { entryModel } from '../src/ui/screens/entry';
import { resultsModel, splitLines } from '../src/ui/screens/results';
import { floorName } from '../src/ui/hud-model';
import { settingsModel } from '../src/ui/screens/settings';
import { titleModel } from '../src/ui/screens/title';
import { weekModel, type WeekView } from '../src/ui/screens/week';
import { building1 } from './helpers';

const base: RunResult = {
  mode: 'dry',
  buildingId: 'building-001',
  buildingName: 'Copperline Savings Bank',
  entry: 0,
  escaped: true,
  clean: true,
  score: 4_420_000, // $2.4M kept ×1.84 speed for 1:35
  carried: 2_000,
  bags: 3,
  ticks: 30 * 95,
  phases: { infiltrate: 30 * 40, crack: 30 * 12, loot: 30 * 18, getaway: 30 * 25 },
  leftInVault: 0,
  vaultOpened: true,
};
const INFO: WeekInfo = {
  online: true,
  number: 12,
  buildingId: 'building-001',
  crews: 18_402,
  topTake: 6_020_000,
  note: null,
};
const MON = weekStart(Date.UTC(2026, 10, 25));

const entry = (rank: number, name: string, score: number, me = false): BoardEntry => ({
  rank,
  displayName: name,
  score,
  ticks: 3000,
  isFounder: false,
  mask: null,
  me,
});
const boardOf = (top: BoardEntry[], extra: Partial<BoardResponse> = {}): BoardResponse => ({
  weekId: 12,
  scope: 'global',
  board: 'ranked',
  total: top.length,
  top,
  around: [],
  me: top.find((e) => e.me) ?? null,
  ...extra,
});
const GLOBAL = boardOf(
  Array.from({ length: 12 }, (_, i) => entry(i + 1, `crew${i}`, 6_020_000 - i * 100_000)),
);
const view = (over: Partial<WeekView> = {}): WeekView => ({
  info: INFO,
  global: GLOBAL,
  friends: boardOf([entry(1, 'quietcarl', 3_480_000), entry(2, 'Me', 2_500_000, true)], {
    scope: 'friends',
    board: 'practice',
  }),
  shot: null,
  signedIn: true,
  ...over,
});

describe('title', () => {
  it("shows this week's #1 take and how many thieves have gone in", () => {
    expect(titleModel(INFO)).toEqual({
      top: "This week's #1: 6,020,000 pts",
      crews: '18,402 thieves have gone in',
    });
    expect(titleModel({ ...INFO, topTake: null, crews: 1 })).toEqual({
      top: 'No take yet this week',
      crews: '1 thief has gone in',
    });
  });

  it('says why when offline, and nothing while loading', () => {
    expect(titleModel(offlineWeek())).toEqual({ top: 'Offline: practice only', crews: '' });
    expect(titleModel(null)).toEqual({ top: '', crews: '' });
  });
});

describe('week', () => {
  it('shows the whole job and no ranked shot before Friday', () => {
    const m = weekModel(building1(), view(), MON + DAY_MS + 3_600_000, null); // Tue 01:00
    expect(m.name).toBe('Copperline Savings Bank');
    expect(m.week).toBe('Week 12 · Tue');
    const b = building1();
    expect(m.job.map((j) => j.label)).toEqual([
      ...b.floors.map((_, i) => floorName(b, i)),
      'Getaway',
    ]);
    expect(m.job.find((j) => j.detail.includes('vault'))?.label).toBe(floorName(b, b.vault.floor));
    expect(m.best).toBe('No dry runs yet');
    expect(m.ranked).toMatchObject({ action: null, note: 'Ranked window opens in 2d 23h' });
    expect(m.global).toHaveLength(12); // the whole top list (up to 100), scrolling
    expect(m.global[0]).toEqual({ rank: '#1', name: 'crew0', score: '6,020,000 pts', you: false });
    expect(m.you).toBe('You: no shot taken yet');
  });

  it('shows the friends practice board with you on it', () => {
    const m = weekModel(building1(), view(), MON + 5 * DAY_MS, 2_500_000);
    expect(m.best).toBe('2,500,000 pts');
    expect(m.friends).toEqual([
      { rank: '#1', name: 'quietcarl', score: '3,480,000 pts', you: false },
      { rank: '#2', name: 'You', score: '2,500,000 pts', you: true },
    ]);
    expect(m.friendsFoot).toBeNull();
    const alone = view({ friends: boardOf([entry(1, 'Me', 900_000, true)], { scope: 'friends' }) });
    expect(weekModel(building1(), alone, MON, null).friendsFoot).toBe(
      'Add friends by code in Profile',
    );
  });

  it('offers the shot Friday to Sunday, asking guests to sign in', () => {
    const fri = MON + 4 * DAY_MS + 60_000;
    expect(weekModel(building1(), view(), fri, null).ranked).toMatchObject({
      action: 'take',
      note: 'One shot. No retries.',
    });
    expect(weekModel(building1(), view({ signedIn: false }), fri, null).ranked).toMatchObject({
      action: 'take',
      note: 'Sign in to take it',
    });
  });

  it('plays offline with the local calendar and no boards', () => {
    const v = view({ info: offlineWeek(), global: null, friends: null });
    const m = weekModel(building1(), v, MON + 5 * DAY_MS, null);
    expect(m.week).toBe('Practice · Sat');
    expect(m.ranked).toMatchObject({ action: null, note: 'Offline: practice only' });
    expect(m.global).toEqual([]);
    expect(m.you).toBe('');
  });
});

describe('entry select', () => {
  it('lists every entry and locks those on closed floors', () => {
    const b = building1();
    expect(entryModel(b, 1).entries.map((e) => [e.name, e.locked])).toEqual([
      ['Front door', false],
      ['Loading yard', false],
    ]);
    const upstairs = { ...b, entries: b.entries.map((e, i) => (i === 1 ? { ...e, floor: 1 } : e)) };
    expect(entryModel(upstairs, 1).entries[1]?.locked).toBe(true);
    expect(entryModel(upstairs, 2).entries[1]?.locked).toBe(false);
  });
});

describe('results', () => {
  it('shows a clean escape with the bonus, splits and a new practice best', () => {
    const m = resultsModel(base, 1_800_000);
    expect(m).toMatchObject({
      heading: 'Escaped',
      money: '4,420,000 pts',
      breakdown: '$2,400,000 kept ×1.84 speed (1:35)',
      clean: true,
      detail: '3 bags out, never spotted: +20% Clean bonus',
      best: 'New practice best! (was 1,800,000 pts)',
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

  it('rounds phase times so they add up to the total', () => {
    // Caught at the lock 2.1 s in: 0.5 s to the door, 1.6 s at it.
    const r = {
      ...base,
      ticks: 63,
      phases: { infiltrate: 15, crack: 48, loot: null, getaway: null },
    };
    expect(splitLines(r).map((s) => s.time)).toEqual(['0:01', '0:02', '—', '—', '0:03']);
  });

  it('shows a catch and the 25% kept', () => {
    const caught = { ...base, escaped: false, clean: false, score: 500_000 };
    const m = resultsModel(caught, 3_000_000);
    expect(m).toMatchObject({ heading: 'Caught', money: '500,000 pts', clean: false });
    expect(m.breakdown).toBe('$500,000 kept, no speed bonus when caught');
    expect(m.detail).toBe('Caught with $2.00M: you keep 25%');
    expect(m.best).toBe('Practice best: 3,000,000 pts');
    expect(resultsModel({ ...caught, carried: 0, score: 0 }, null).breakdown).toBe('');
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
    expect(debriefTip({ ...base, vaultOpened: false, escaped: false })).toContain('vault lock');
  });

  it('picks the tip from what cost the run', () => {
    expect(debriefTip({ ...base, escaped: false })).toContain('25%');
    expect(debriefTip({ ...base, clean: false })).toContain('Clean bonus');
    expect(debriefTip({ ...base, leftInVault: 750 })).toContain('$750K');
    expect(debriefTip(base)).toContain('faster');
  });

  it('lists each phase with your time; rivals only come with a ranked shot', () => {
    const m = debriefModel({ ...base, leftInVault: 1_250 });
    expect(m.phases[0]).toEqual({ label: 'Infiltrate', you: '0:40', above: '—', top: '—' });
    expect(m.left).toBe('$1.25M');
    expect(m.foot).toContain('after your ranked shot');
  });
});

describe('settings', () => {
  it('labels the volume and clamps it', () => {
    expect(settingsModel({ volume: 80, bloom: true, keys: DEFAULT_KEYS, stats: null })).toEqual({
      volume: 80,
      volumeLabel: '80%',
      bloom: true,
      keys: DEFAULT_KEYS,
      stats: null,
    });
    expect(
      settingsModel({ volume: 0, bloom: false, keys: DEFAULT_KEYS, stats: null }).volumeLabel,
    ).toBe('Muted');
    expect(
      settingsModel({ volume: 140, bloom: false, keys: DEFAULT_KEYS, stats: null }).volume,
    ).toBe(100);
  });
});

describe('entry select: Scout Cam (T18)', () => {
  it('has no Scout Cam line unless the ad director offers it', () => {
    expect(entryModel(building1(), 1).scoutCam).toBeNull();
  });

  it('offers the button, disables it while the ad is up, then shows the result', () => {
    expect(entryModel(building1(), 1, 'offer').scoutCam).toEqual({
      button: true,
      busy: false,
      status: '',
    });
    expect(entryModel(building1(), 1, 'watching').scoutCam?.busy).toBe(true);
    const ready = entryModel(building1(), 1, 'ready').scoutCam;
    expect(ready?.button).toBe(false);
    expect(ready?.status).toMatch(/camera cone/);
    // No ad came: the button goes rather than staying clickable with no effect.
    expect(entryModel(building1(), 1, 'failed').scoutCam?.button).toBe(false);
  });
});
