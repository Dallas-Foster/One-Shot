import { describe, expect, it } from 'vitest';
import building001 from '../../../content/buildings/building-001.json';
import rookie from '../../../content/buildings/rookie.json';
import { BuildingJson } from '../src/building';
import { BuildingResponse, WeekCurrentResponse, WeekIdParams } from '../src/schemas';

describe('BuildingJson', () => {
  it('accepts every converted building in content/buildings', () => {
    expect(BuildingJson.parse(building001).id).toBe('building-001');
    expect(BuildingJson.parse(rookie).id).toBe('rookie');
  });

  it('rejects bad shapes', () => {
    const bad = (patch: Record<string, unknown>) =>
      BuildingJson.safeParse({ ...building001, ...patch }).success;
    expect(bad({})).toBe(true);
    expect(bad({ version: 0 })).toBe(false);
    expect(bad({ floors: [] })).toBe(false);
    expect(bad({ vault: { ...building001.vault, code: [1, 2] } })).toBe(false);
    expect(bad({ exits: [{ type: 'car', floor: 0, x: 1, y: 1 }] })).toBe(false);
    expect(bad({ floors: [{ width: 1, height: 1, tiles: [9] }] })).toBe(false);
    expect(bad({ loot: [{ type: 'gold', floor: 0, x: 1.5, y: 1, inVault: false }] })).toBe(false);
    expect(bad({ floors: [{ width: 1, height: 1, tiles: [11] }] })).toBe(false);
    expect(bad({ decor: [{ kind: '', floor: 0, x: 1, y: 1, rot: 0 }] })).toBe(false);
  });

  it('takes cover tiles and decor, and buildings without decor', () => {
    const ok = (patch: Record<string, unknown>) =>
      BuildingJson.safeParse({ ...building001, ...patch }).success;
    expect(ok({ floors: [{ width: 1, height: 1, tiles: [10] }] })).toBe(true);
    expect(ok({ decor: [{ kind: 'desk', floor: 0, x: 1, y: 1, rot: 90 }] })).toBe(true);
    const bare: Record<string, unknown> = { ...building001 };
    delete bare.decor;
    expect(BuildingJson.safeParse(bare).success).toBe(true);
  });
});

describe('week schemas', () => {
  it('parses week ids from route params', () => {
    expect(WeekIdParams.parse({ weekId: '12' }).weekId).toBe(12);
    expect(WeekIdParams.safeParse({ weekId: '0' }).success).toBe(false);
    expect(WeekIdParams.safeParse({ weekId: 'abc' }).success).toBe(false);
    expect(WeekIdParams.safeParse({ weekId: '1.5' }).success).toBe(false);
    expect(WeekIdParams.safeParse({ weekId: '99999999999' }).success).toBe(false);
  });

  it('describes /week/current and /building/:weekId bodies', () => {
    const iso = '2026-11-30T00:00:00.000Z';
    const week = {
      week: 1,
      buildingId: 'building-001',
      buildingVersion: 1,
      buildingName: 'Copperline Savings Bank',
      status: 'open',
      startsAt: iso,
      rankedOpensAt: iso,
      rankedClosesAt: iso,
      endsAt: iso,
      floorOpensAt: [iso],
      unlockedFloors: 1,
      getawayOpensAt: iso,
      getawayOpen: false,
      rankedOpen: false,
      serverTime: iso,
      crews: 0,
      topTake: null,
    };
    expect(WeekCurrentResponse.parse(week)).toEqual(week);
    expect(WeekCurrentResponse.safeParse({ ...week, status: 'done' }).success).toBe(false);
    const res = { weekId: 1, unlockedFloors: 1, getawayOpen: false, building: building001 };
    expect(BuildingResponse.parse(res).building.name).toBe('Copperline Savings Bank');
    expect(BuildingResponse.safeParse({ ...res, unlockedFloors: 0 }).success).toBe(false);
  });
});
