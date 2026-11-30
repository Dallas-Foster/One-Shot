// The decor catalog (src/decor.ts): footprints and kinds.
import { describe, expect, it } from 'vitest';
import { DECOR, DEFAULT_COVER, footprint, footprintSize, isDecorKind } from '../src/decor';

describe('decor catalog', () => {
  it('knows its kinds and nothing else', () => {
    expect(isDecorKind('desk')).toBe(true);
    expect(isDecorKind('toString')).toBe(false);
    expect(isDecorKind('throne')).toBe(false);
  });

  it('shows a solid piece on bare cover tiles', () => {
    expect(DECOR[DEFAULT_COVER].solid).toBe(true);
  });

  it('turns footprints a quarter turn at 90 and 270', () => {
    const van = DECOR.parked_van;
    expect(footprintSize(van, 0)).toEqual([1, 2]);
    expect(footprintSize(van, 90)).toEqual([2, 1]);
    expect(footprintSize(van, 180)).toEqual([1, 2]);
    expect(footprint(van, { x: 4, y: 6, rot: 270 })).toEqual([
      { x: 4, y: 6 },
      { x: 5, y: 6 },
    ]);
    expect(footprint(DECOR.desk, { x: 1, y: 1, rot: 90 })).toEqual([{ x: 1, y: 1 }]);
    expect(footprint(DECOR.helipad, { x: 0, y: 0, rot: 0 })).toHaveLength(9);
  });

  it('only uses the generated kit and vehicle models', () => {
    for (const def of Object.values(DECOR)) {
      expect(['kit', 'vehicles']).toContain(def.source);
      expect(def.size.every((n) => Number.isInteger(n) && n >= 1)).toBe(true);
    }
  });
});
