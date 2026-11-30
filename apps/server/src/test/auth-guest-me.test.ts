import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { ErrorResponse, MeResponse } from '@one-job/shared';
import { signSession, SESSION_TTL_SECONDS } from '../auth/jwt';
import { equipped, inventory, items, users } from '../db/schema';
import { AUTH_RATE_LIMITS } from '../routes/auth';
import { bearer, newGuest, testEnv, useTestApp } from './helpers';

const t = useTestApp();

describe('POST /auth/guest', () => {
  it('creates a guest with a friend code and returns a working session', async () => {
    const { token, user } = await newGuest(t.app);
    expect(user.kind).toBe('guest');
    expect(user.loot).toBe(0);
    expect(user.email).toBeNull();
    expect(user.displayName).toMatch(/^Guest \d{4}$/);
    const rows = await t.db.select().from(users).where(eq(users.id, user.id));
    expect(rows[0]?.friendCode).toBe(user.friendCode);

    const me = await t.app.inject({ method: 'GET', url: '/me', headers: bearer(token) });
    expect(me.statusCode).toBe(200);
    expect(MeResponse.parse(me.json()).id).toBe(user.id);
  });

  it('gives every guest a distinct friend code', async () => {
    const codes = new Set<string>();
    for (let i = 0; i < 8; i++) codes.add((await newGuest(t.app)).user.friendCode);
    expect(codes.size).toBe(8);
  });

  it('is rate-limited per IP', async () => {
    const max = AUTH_RATE_LIMITS.guest.max;
    for (let i = 0; i < max; i++) await newGuest(t.app, '10.1.1.1');
    const blocked = await t.app.inject({
      method: 'POST',
      url: '/auth/guest',
      remoteAddress: '10.1.1.1',
    });
    expect(blocked.statusCode).toBe(429);
    expect(ErrorResponse.parse(blocked.json()).error).toBe('rate_limited');
    // Another IP is unaffected.
    await newGuest(t.app, '10.2.2.2');
  });
});

describe('GET /me', () => {
  it('rejects missing, malformed and foreign tokens', async () => {
    const none = await t.app.inject({ method: 'GET', url: '/me' });
    expect(none.statusCode).toBe(401);
    expect(ErrorResponse.parse(none.json()).error).toBe('unauthorized');
    const junk = await t.app.inject({ method: 'GET', url: '/me', headers: bearer('abc.def.ghi') });
    expect(junk.statusCode).toBe(401);
    const { user } = await newGuest(t.app);
    const forged = signSession(user, 'another-secret-that-is-32-characters!!', 1);
    const res = await t.app.inject({ method: 'GET', url: '/me', headers: bearer(forged) });
    expect(res.statusCode).toBe(401);
  });

  it('rejects a session after 30 days', async () => {
    const { token } = await newGuest(t.app);
    t.clock.now += SESSION_TTL_SECONDS * 1000;
    const res = await t.app.inject({ method: 'GET', url: '/me', headers: bearer(token) });
    expect(res.statusCode).toBe(401);
  });

  it('rejects the session of a deleted user', async () => {
    const { token, user } = await newGuest(t.app);
    await t.db.delete(users).where(eq(users.id, user.id));
    const res = await t.app.inject({ method: 'GET', url: '/me', headers: bearer(token) });
    expect(res.statusCode).toBe(401);
  });

  it('returns loot, inventory and the equipped mask, and updates last_seen_at', async () => {
    const { token, user } = await newGuest(t.app);
    await t.db.insert(items).values([
      { id: 'mask-fox', kind: 'mask', name: 'Fox', lootCost: 500 },
      { id: 'mask-owl', kind: 'mask', name: 'Owl', priceCents: 199 },
    ]);
    await t.db.update(users).set({ loot: 750 }).where(eq(users.id, user.id));
    await t.db.insert(inventory).values([
      { userId: user.id, itemId: 'mask-fox', source: 'loot', acquiredAt: new Date(1000) },
      { userId: user.id, itemId: 'mask-owl', source: 'grant', acquiredAt: new Date(2000) },
    ]);
    await t.db.insert(equipped).values({ userId: user.id, slot: 'mask', itemId: 'mask-owl' });
    t.clock.now += 60_000;

    const res = await t.app.inject({ method: 'GET', url: '/me', headers: bearer(token) });
    const me = MeResponse.parse(res.json());
    expect(me.loot).toBe(750);
    expect(me.inventory.map((i) => [i.itemId, i.source])).toEqual([
      ['mask-fox', 'loot'],
      ['mask-owl', 'grant'],
    ]);
    expect(me.equipped.mask).toBe('mask-owl');
    const [row] = await t.db.select().from(users).where(eq(users.id, user.id));
    expect(row?.lastSeenAt.getTime()).toBe(t.clock.now);
  });
});

describe('app', () => {
  it('sends CORS headers only to allowed origins', async () => {
    const preflight = (origin: string) =>
      t.app.inject({
        method: 'OPTIONS',
        url: '/auth/guest',
        headers: { origin, 'access-control-request-method': 'POST' },
      });
    const ok = await preflight('https://games.crazygames.com');
    expect(ok.headers['access-control-allow-origin']).toBe('https://games.crazygames.com');
    expect(String(ok.headers['access-control-allow-headers'])).toMatch(/authorization/i);
    const local = await preflight('http://localhost:5173');
    expect(local.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const evil = await preflight('https://evil.example');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers unknown routes and bad JSON with error bodies', async () => {
    const missing = await t.app.inject({ method: 'GET', url: '/nope' });
    expect(missing.statusCode).toBe(404);
    expect(ErrorResponse.parse(missing.json()).error).toBe('not_found');
    const bad = await t.app.inject({
      method: 'POST',
      url: '/auth/magic/start',
      headers: { 'content-type': 'application/json' },
      payload: '{nope',
    });
    expect(bad.statusCode).toBe(400);
    expect(ErrorResponse.parse(bad.json()).error).toBe('bad_request');
  });

  it('honours X-Forwarded-For only when TRUST_PROXY is set', async () => {
    const app = await t.rebuild({ env: testEnv({ TRUST_PROXY: 'true' }) });
    for (let i = 0; i < AUTH_RATE_LIMITS.guest.max; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/guest',
        headers: { 'x-forwarded-for': '203.0.113.7' },
      });
      expect(res.statusCode).toBe(200);
    }
    const viaProxy = (ip: string) =>
      app.inject({ method: 'POST', url: '/auth/guest', headers: { 'x-forwarded-for': ip } });
    expect((await viaProxy('203.0.113.7')).statusCode).toBe(429);
    expect((await viaProxy('203.0.113.8')).statusCode).toBe(200);
  });
});
