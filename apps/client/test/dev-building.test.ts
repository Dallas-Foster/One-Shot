// Dev aid ?building=: practice any bundled building before its week, without submitting; the
// preview carries the week number that building opens in at launch.
import { describe, expect, it } from 'vitest';
import { offlineWeek, withDevBuilding, type WeekBundle } from '../src/app/week-data';
import { WEEKLY_BUILDINGS, launchWeek, loadBuilding } from '../src/game/buildings';
import { rankedLine, weekModel } from '../src/ui/screens/week';
import { building1 } from './helpers';

const bundle = (): WeekBundle => ({
  week: { ...offlineWeek(), online: true, number: 1, note: null },
  building: building1(),
  served: { weekId: 1, unlockedFloors: 3, getawayOpen: true },
  global: null,
  friends: null,
  shot: null,
  skewMs: 0,
});

describe('withDevBuilding', () => {
  it('swaps in the bundled building and drops what was served, so nothing is submitted', async () => {
    const wb = await withDevBuilding(bundle(), 'building-003', loadBuilding);
    expect(wb.building.name).toBe('Vantage Data Exchange');
    expect(wb.building.floors).toHaveLength(4);
    expect(wb.served).toBeNull();
  });

  it('labels a preview with the week its building opens in, and offers no ranked shot', async () => {
    const wb = await withDevBuilding(bundle(), 'building-002', loadBuilding);
    expect(wb.week).toMatchObject({ number: 2, buildingId: 'building-002', preview: true });
    const view = { info: wb.week, global: null, friends: null, shot: null, signedIn: true };
    const tue = Date.UTC(2026, 11, 1, 12);
    expect(weekModel(wb.building, view, tue, null).week).toBe('Week 2 · Preview · Tue');
    const fri = Date.UTC(2026, 11, 4, 12);
    expect(rankedLine(view, fri)).toMatchObject({ action: null, note: 'Preview: dry runs only' });
  });

  it('leaves the week alone without the option or for the same building', async () => {
    const wb = bundle();
    expect(await withDevBuilding(wb, null, loadBuilding)).toBe(wb);
    expect(await withDevBuilding(wb, 'building-001', loadBuilding)).toBe(wb);
  });

  it('bundles all three weekly buildings, opening in weeks 1, 2 and 3', async () => {
    expect(WEEKLY_BUILDINGS.map(launchWeek)).toEqual([1, 2, 3]);
    expect(launchWeek('rookie')).toBeNull();
    const names = await Promise.all(
      WEEKLY_BUILDINGS.map(async (id) => (await loadBuilding(id)).name),
    );
    expect(names).toEqual([
      'Copperline Savings Bank',
      'Halloway & Finch Auction House',
      'Vantage Data Exchange',
    ]);
  });
});
