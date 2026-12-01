// POST /me/name: signed-in players choose the name shown on the boards; unique ignoring case,
// once per NAME_COOLDOWN_HOURS, and never overwritten by a later portal sign-in.
import { describe, expect, it } from 'vitest';
import { MeResponse, NAME_COOLDOWN_HOURS } from '@one-job/shared';
import { bearer, newGuest, newMember, useTestApp } from './helpers';

const t = useTestApp();

async function setName(token: string, name: string) {
  return t.app.inject({
    method: 'POST',
    url: '/me/name',
    headers: bearer(token),
    payload: { name },
  });
}

describe('POST /me/name', () => {
  it('lets a signed-in player choose a name, tidied, shown on their profile', async () => {
    const m = await newMember(t, 'namer@example.com');
    expect(m.user.displayName).toMatch(/^Thief \d{4}$/); // the generated default
    expect(m.user.nameChangeableAt).toBeNull();
    const res = await setName(m.token, '  Night   Owl ');
    expect(res.statusCode, res.body).toBe(200);
    const me = MeResponse.parse(res.json());
    expect(me.displayName).toBe('Night Owl');
    expect(Date.parse(me.nameChangeableAt ?? '')).toBe(
      t.clock.now + NAME_COOLDOWN_HOURS * 3_600_000,
    );
  });

  it('refuses guests and names that break the rules', async () => {
    const g = await newGuest(t.app);
    expect((await setName(g.token, 'Night Owl')).statusCode).toBe(403);
    const m = await newMember(t, 'rules@example.com');
    for (const bad of ['ab', 'Admin', 'hi!', 'Thief 1234']) {
      const res = await setName(m.token, bad);
      expect(res.statusCode, bad).toBe(400);
    }
  });

  it('keeps names unique ignoring case', async () => {
    const a = await newMember(t, 'a@example.com');
    const b = await newMember(t, 'b@example.com');
    expect((await setName(a.token, 'Quiet Carl')).statusCode).toBe(200);
    const clash = await setName(b.token, 'quiet carl');
    expect(clash.statusCode).toBe(409);
    expect(clash.json()).toMatchObject({ error: 'name_taken' });
  });

  it('allows one change per cooldown; re-sending the same name is fine', async () => {
    const m = await newMember(t, 'often@example.com');
    expect((await setName(m.token, 'First Try')).statusCode).toBe(200);
    expect((await setName(m.token, 'First Try')).statusCode).toBe(200);
    const soon = await setName(m.token, 'Second Try');
    expect(soon.statusCode).toBe(429);
    expect(soon.json()).toMatchObject({ error: 'too_soon' });
    t.clock.now += NAME_COOLDOWN_HOURS * 3_600_000 + 1;
    const later = await setName(m.token, 'Second Try');
    expect(later.statusCode).toBe(200);
    expect(MeResponse.parse(later.json()).displayName).toBe('Second Try');
  });
});
