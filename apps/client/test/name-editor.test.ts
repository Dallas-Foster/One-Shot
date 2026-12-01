// "Your name on the boards" on the Profile screen.
import { describe, expect, it } from 'vitest';
import type { MeResponse } from '@one-job/shared';
import { nameEditorModel, nameInputProblem } from '../src/ui/screens/name-editor';

const me = (over: Partial<MeResponse> = {}): MeResponse => ({
  id: '00000000-0000-4000-8000-000000000001',
  kind: 'email',
  displayName: 'Thief 0042',
  email: 'a@example.com',
  friendCode: 'AB3KQ7',
  loot: 0,
  isFounder: false,
  inventory: [],
  equipped: { mask: null },
  nameChangeableAt: null,
  ...over,
});

describe('name editor', () => {
  it('is only for signed-in players', () => {
    expect(nameEditorModel(null, 0).show).toBe(false);
    expect(nameEditorModel(me({ kind: 'guest' }), 0).show).toBe(false);
    expect(nameEditorModel(me(), 0)).toMatchObject({
      show: true,
      current: 'Thief 0042',
      locked: '',
    });
  });

  it('says when the name can change again', () => {
    const now = Date.UTC(2026, 11, 1, 12);
    const later = new Date(now + 5.5 * 3_600_000).toISOString();
    expect(nameEditorModel(me({ nameChangeableAt: later }), now).locked).toBe(
      'You can change it again in 6 h.',
    );
  });

  it('checks the name before sending, with the server rules', () => {
    expect(nameInputProblem('  Night  Owl ', 'Thief 0042')).toBeNull();
    expect(nameInputProblem('Thief 0042', 'Thief 0042')).toMatch(/already your name/);
    expect(nameInputProblem('ab', 'x')).toMatch(/at least 3/);
    expect(nameInputProblem('Admin', 'x')).toMatch(/reserved/);
  });
});
