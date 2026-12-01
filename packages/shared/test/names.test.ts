// Player name rules shared by the profile screen and POST /me/name.
import { describe, expect, it } from 'vitest';
import { SetNameRequest, nameProblem, squashName, tidyName } from '../src/names';

describe('player names', () => {
  it('accepts ordinary names, tidied', () => {
    for (const n of ['Dallas', 'quiet_carl', 'Night Owl 7', 'Zoë-K', 'a.b.c', 'Rook99']) {
      expect(nameProblem(n), n).toBeNull();
    }
    expect(tidyName('  Night   Owl  ')).toBe('Night Owl');
    expect(SetNameRequest.parse({ name: '  Night   Owl ' }).name).toBe('Night Owl');
  });

  it('refuses names that are too short, too long or use odd characters', () => {
    expect(nameProblem('ab')).toMatch(/at least 3/);
    expect(nameProblem('a'.repeat(17))).toMatch(/at most 16/);
    expect(nameProblem('hi!')).toMatch(/letters, numbers/);
    expect(nameProblem('<b>x</b>')).toMatch(/letters, numbers/);
    expect(nameProblem('12345')).toMatch(/one letter/);
  });

  it('refuses impersonation, generated defaults and blocked words, through look-alikes', () => {
    expect(nameProblem('Admin')).toMatch(/reserved/);
    expect(nameProblem('One Job')).toMatch(/reserved/);
    expect(nameProblem('ONEJOB_support')).toMatch(/reserved/);
    expect(nameProblem('Modest Mouse')).toBeNull(); // no false positive on "mod"
    expect(nameProblem('Thief 1234')).toMatch(/your own/);
    expect(nameProblem('Guest 0042')).toMatch(/your own/);
    expect(nameProblem('sh1t head')).toMatch(/different/);
    expect(squashName('N4z1 _ x')).toBe('nazix');
    expect(SetNameRequest.safeParse({ name: 'Admin' }).success).toBe(false);
  });
});
