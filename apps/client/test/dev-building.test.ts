// Dev aid ?building=: practise any bundled building before its week, without submitting.
import { describe, expect, it } from 'vitest';
import { offlineWeek, withDevBuilding, type WeekBundle } from '../src/app/week-data';
import { loadBuilding } from '../src/game/buildings';
import { building1 } from './helpers';

const bundle = (): WeekBundle => ({
  week: offlineWeek(),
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

  it('leaves the week alone without the option or for the same building', async () => {
    const wb = bundle();
    expect(await withDevBuilding(wb, null, loadBuilding)).toBe(wb);
    expect(await withDevBuilding(wb, 'building-001', loadBuilding)).toBe(wb);
  });

  it('bundles all three weekly buildings', async () => {
    const names = await Promise.all(
      ['building-001', 'building-002', 'building-003'].map(
        async (id) => (await loadBuilding(id)).name,
      ),
    );
    expect(names).toEqual([
      'Copperline Savings Bank',
      'Halloway & Finch Auction House',
      'Vantage Data Exchange',
    ]);
  });
});
