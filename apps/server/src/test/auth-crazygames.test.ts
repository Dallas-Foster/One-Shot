import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ErrorResponse } from '@one-job/shared';
import { users } from '../db/schema';
import {
  bearer,
  cgPayload,
  newGuest,
  rsaKeys,
  session,
  signJwt,
  startKeyServer,
  testEnv,
  useTestApp,
  type KeyServer,
} from './helpers';

const keys = rsaKeys();
let server: KeyServer;

beforeAll(async () => {
  server = await startKeyServer(keys.publicPem);
});
afterAll(() => server.close());

const t = useTestApp();

// The real verifier, pointed at the local key server through CRAZYGAMES_PUBLIC_KEY_URL.
beforeEach(async () => {
  await t.rebuild({ env: testEnv({ CRAZYGAMES_PUBLIC_KEY_URL: server.url }) });
});

const signIn = (token: string, headers: Record<string, string> = {}, ip = '10.0.0.1') =>
  t.app.inject({
    method: 'POST',
    url: '/auth/crazygames',
    payload: { token },
    headers,
    remoteAddress: ip,
  });

const tokenFor = (extra: Record<string, unknown> = {}) =>
  signJwt(keys.privateKey, cgPayload(t.clock.now, extra));

describe('POST /auth/crazygames', () => {
  it('verifies a locally signed token and creates the user', async () => {
    const { user, token } = session(await signIn(tokenFor()));
    expect(user.kind).toBe('crazygames');
    expect(user.displayName).toBe('NightOwl');
    const [row] = await t.db.select().from(users).where(eq(users.id, user.id));
    expect(row?.externalId).toBe('cg-user-1');
    const me = await t.app.inject({ method: 'GET', url: '/me', headers: bearer(token) });
    expect(me.statusCode).toBe(200);
  });

  it('signs the same CrazyGames user back in and keeps the name in sync', async () => {
    const first = session(await signIn(tokenFor()));
    const second = session(await signIn(tokenFor({ username: 'DayOwl' })));
    expect(second.user.id).toBe(first.user.id);
    expect(second.user.displayName).toBe('DayOwl');
    expect(await t.db.select().from(users)).toHaveLength(1);
  });

  it('rejects tokens for another game, expired tokens and foreign signatures', async () => {
    const cases = [
      tokenFor({ gameId: 'someone-elses-game' }),
      tokenFor({ exp: Math.floor(t.clock.now / 1000) - 1 }),
      signJwt(rsaKeys().privateKey, cgPayload(t.clock.now)),
      'garbage',
    ];
    for (const token of cases) {
      const res = await signIn(token);
      expect(res.statusCode).toBe(401);
      expect(ErrorResponse.parse(res.json()).error).toBe('invalid_token');
    }
    expect(await t.db.select().from(users)).toHaveLength(0);
  });

  it('merges the guest on this device', async () => {
    const guest = await newGuest(t.app);
    await t.db.update(users).set({ loot: 300 }).where(eq(users.id, guest.user.id));
    const { user } = session(await signIn(tokenFor(), bearer(guest.token)));
    expect(user.loot).toBe(300);
    expect(await t.db.select().from(users).where(eq(users.id, guest.user.id))).toHaveLength(0);
  });

  it('limits new accounts per IP per day', async () => {
    for (let i = 0; i < 3; i++)
      session(await signIn(tokenFor({ userId: `cg-${i}` }), {}, '10.7.7.7'));
    const refused = await signIn(tokenFor({ userId: 'cg-3' }), {}, '10.7.7.7');
    expect(refused.statusCode).toBe(429);
    expect(ErrorResponse.parse(refused.json()).error).toBe('too_many_accounts');
    session(await signIn(tokenFor({ userId: 'cg-0' }), {}, '10.7.7.7'));
  });

  it('answers 503 when the game id is not configured or the key cannot be fetched', async () => {
    await t.rebuild({
      env: testEnv({ CRAZYGAMES_PUBLIC_KEY_URL: server.url, CRAZYGAMES_GAME_ID: '' }),
    });
    const unconfigured = await signIn(tokenFor());
    expect(unconfigured.statusCode).toBe(503);
    expect(ErrorResponse.parse(unconfigured.json()).error).toBe('not_configured');

    await t.rebuild({ env: testEnv({ CRAZYGAMES_PUBLIC_KEY_URL: 'http://127.0.0.1:9/key.json' }) });
    const down = await signIn(tokenFor());
    expect(down.statusCode).toBe(503);
    expect(ErrorResponse.parse(down.json()).error).toBe('upstream_unavailable');
  });
});
