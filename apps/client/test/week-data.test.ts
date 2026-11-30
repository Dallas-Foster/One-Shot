// T17: loading this week from the server (week, served building, boards, shot), with the offline
// fallback that keeps practice playable.
import { describe, expect, it } from 'vitest';
import type { BoardResponse, ResultsResponse, WeekCurrentResponse } from '@one-job/shared';
import { ApiError } from '../src/app/api';
import {
  NO_WEEK_NOTE,
  OFFLINE_NOTE,
  bestOf,
  loadWeekBundle,
  withPending,
  type WeekDeps,
} from '../src/app/week-data';
import { building1 } from './helpers';

const NOW = Date.UTC(2026, 11, 2, 12);
const week: WeekCurrentResponse = {
  week: 12,
  buildingId: 'building-001',
  buildingVersion: 1,
  buildingName: 'Copperline Savings Bank',
  status: 'open',
  startsAt: '2026-11-30T00:00:00.000Z',
  rankedOpensAt: '2026-12-04T00:00:00.000Z',
  rankedClosesAt: '2026-12-06T23:59:59.000Z',
  endsAt: '2026-12-07T00:00:00.000Z',
  floorOpensAt: [],
  unlockedFloors: 3,
  getawayOpensAt: '2026-12-03T00:00:00.000Z',
  getawayOpen: false,
  rankedOpen: false,
  serverTime: new Date(NOW + 4_000).toISOString(),
  crews: 7,
  topTake: null,
};
const board = (scope: 'global' | 'friends'): BoardResponse => ({
  weekId: 12,
  scope,
  board: scope === 'global' ? 'ranked' : 'practice',
  total: 0,
  top: [],
  around: [],
  me: null,
});

function deps(o: { online?: boolean; noWeek?: boolean; member?: boolean } = {}): {
  d: WeekDeps;
  calls: string[];
} {
  const calls: string[] = [];
  const d: WeekDeps = {
    session: {
      ready: async () => (o.online === false ? null : ({} as never)),
      isMember: () => o.member === true,
    },
    api: {
      weekCurrent: async () => {
        calls.push('week');
        if (o.noWeek === true) throw new ApiError(404, 'not_found');
        return week;
      },
      building: async (id) => {
        calls.push(`building ${id}`);
        return { weekId: id, unlockedFloors: 3, getawayOpen: false, building: building1() };
      },
      board: async (_id, q) => {
        calls.push(`board ${q.scope}`);
        return board(q.scope === 'friends' ? 'friends' : 'global');
      },
      results: async () => {
        calls.push('results');
        throw new ApiError(404, 'not_found');
      },
    },
    localBuilding: async () => building1(),
    clientNow: () => NOW,
  };
  return { d, calls };
}

describe('week bundle', () => {
  it('loads the week, the served building and both boards', async () => {
    const { d, calls } = deps();
    const wb = await loadWeekBundle(d);
    expect(wb.week).toMatchObject({ online: true, number: 12, crews: 7, topTake: null });
    expect(wb.served).toEqual({ weekId: 12, unlockedFloors: 3, getawayOpen: false });
    expect(wb.skewMs).toBe(4_000);
    expect(wb.shot).toBeNull();
    expect(calls).toEqual(['week', 'building 12', 'board global', 'board friends']);
  });

  it("asks for a signed-in player's shot (none yet is fine)", async () => {
    const { d, calls } = deps({ member: true });
    expect((await loadWeekBundle(d)).shot).toBeNull();
    expect(calls).toContain('results');
  });

  it('falls back to offline practice with the bundled building', async () => {
    const off = await loadWeekBundle(deps({ online: false }).d);
    expect(off.week).toMatchObject({ online: false, note: OFFLINE_NOTE, number: null });
    expect(off.served).toBeNull();
    expect(off.building.id).toBe('building-001');
    const none = await loadWeekBundle(deps({ noWeek: true }).d);
    expect(none.week.note).toBe(NO_WEEK_NOTE);
  });
});

describe('week helpers', () => {
  it('shows the better practice best of device and server', () => {
    const friends = {
      ...board('friends'),
      me: {
        rank: 2,
        displayName: 'Me',
        score: 900,
        ticks: 1,
        isFounder: false,
        mask: null,
        me: true,
      },
    };
    expect(bestOf(null, null)).toBeNull();
    expect(bestOf(500, friends)).toBe(900);
    expect(bestOf(1_200, friends)).toBe(1_200);
    expect(bestOf(null, friends)).toBe(900);
  });

  it('never offers resume for a shot whose finish waits on this device', () => {
    const started: ResultsResponse = {
      weekId: 12,
      runId: '6f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f',
      status: 'started',
      final: false,
      claimedScore: null,
      claimedTicks: null,
      provisionalRank: null,
      crews: 3,
      medians: { infiltrate: null, crack: null, loot: null, getaway: null },
      result: null,
      above: null,
      top: null,
    };
    const pending = {
      runId: started.runId,
      weekId: 12,
      inputs: 'AAAB',
      claim: { score: 800, ticks: 900, hash: 5 },
    };
    expect(withPending(started, pending)).toMatchObject({ status: 'finished', claimedScore: 800 });
    expect(withPending(started, { ...pending, runId: 'other' })).toBe(started);
    expect(withPending(started, null)).toBe(started);
  });
});
