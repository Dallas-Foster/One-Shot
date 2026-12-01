// Analytics events: one list, every name typed.
import { describe, expect, it } from 'vitest';
import { EVENT_NAMES, type AnalyticsEvent, type EventName } from '../src/events';

describe('analytics events', () => {
  it('lists every event once, including the spec funnel and server events', () => {
    expect(new Set(EVENT_NAMES).size).toBe(EVENT_NAMES.length);
    for (const name of ['app_loaded', 'dry_end', 'shot_end', 'share_click', 'purchase_complete'])
      expect(EVENT_NAMES).toContain(name as EventName);
  });

  it('pairs each name with its own properties (checked by the compiler)', () => {
    const e: AnalyticsEvent = { name: 'equip', props: { item_id: 'hockey' } };
    expect(e.props).toEqual({ item_id: 'hockey' });
  });
});
