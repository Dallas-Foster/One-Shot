import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCrazyGamesVerifier, KeyFetchError } from '../auth/crazygames';
import { consoleMailer, RESEND_ENDPOINT, resendMailer } from '../auth/mailer';
import {
  cgPayload,
  rsaKeys,
  signJwt,
  startKeyServer,
  TEST_GAME_ID,
  type KeyServer,
} from './helpers';

const MSG = { to: 'crew@example.com', subject: 'Hi', text: 'link', html: '<p>link</p>' };

describe('mailers', () => {
  it('posts to the Resend API with the key and sender', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fakeFetch: typeof fetch = (url, init) => {
      calls.push({ url: String(url), init });
      return Promise.resolve(new Response('{"id":"1"}', { status: 200 }));
    };
    await resendMailer('re_key', 'ONE JOB <crew@mail.example>', fakeFetch).send(MSG);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(RESEND_ENDPOINT);
    expect(new Headers(calls[0]?.init?.headers).get('authorization')).toBe('Bearer re_key');
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      from: 'ONE JOB <crew@mail.example>',
      to: ['crew@example.com'],
      subject: 'Hi',
      text: 'link',
      html: '<p>link</p>',
    });
  });

  it('throws when Resend refuses', async () => {
    const fakeFetch: typeof fetch = () => Promise.resolve(new Response('bad', { status: 422 }));
    await expect(resendMailer('k', 'f', fakeFetch).send(MSG)).rejects.toThrow(/422/);
  });

  it('console mailer prints the message', async () => {
    const lines: string[] = [];
    await consoleMailer((l) => lines.push(l)).send(MSG);
    expect(lines[0]).toContain('crew@example.com');
    expect(lines[0]).toContain('link');
  });
});

describe('CrazyGames verifier (local key server)', () => {
  const keys = rsaKeys();
  const rotated = rsaKeys();
  let server: KeyServer;
  let now = Date.UTC(2026, 10, 30);

  beforeAll(async () => {
    server = await startKeyServer(keys.publicPem);
  });
  afterAll(() => server.close());

  const make = (gameId: string | null = TEST_GAME_ID) =>
    createCrazyGamesVerifier({
      keyUrl: server.url,
      gameId: gameId ?? undefined,
      fetch,
      now: () => now,
    });

  it('verifies a locally signed token fetched from the configured key URL', async () => {
    const before = server.requests;
    const verifier = make();
    const user = await verifier.verify(signJwt(keys.privateKey, cgPayload(now)));
    expect(user).toEqual({ userId: 'cg-user-1', username: 'NightOwl' });
    await verifier.verify(signJwt(keys.privateKey, cgPayload(now)));
    expect(server.requests - before).toBe(1);
  });

  it('accepts a numeric gameId that matches', async () => {
    const verifier = createCrazyGamesVerifier({
      keyUrl: server.url,
      gameId: '4242',
      fetch,
      now: () => now,
    });
    const token = signJwt(keys.privateKey, cgPayload(now, { gameId: 4242 }));
    expect(await verifier.verify(token)).not.toBeNull();
  });

  it('rejects another game, expiry, a foreign key and missing userId', async () => {
    const verifier = make();
    const p = (extra: Record<string, unknown>) => signJwt(keys.privateKey, cgPayload(now, extra));
    expect(await verifier.verify(p({ gameId: 'someone-elses-game' }))).toBeNull();
    expect(await verifier.verify(p({ exp: Math.floor(now / 1000) - 1 }))).toBeNull();
    expect(await verifier.verify(p({ userId: '' }))).toBeNull();
    expect(await verifier.verify(signJwt(rsaKeys().privateKey, cgPayload(now)))).toBeNull();
  });

  it('rejects everything when no game id is configured', async () => {
    expect(await make(null).verify(signJwt(keys.privateKey, cgPayload(now)))).toBeNull();
  });

  it('re-fetches a rotated key, at most once per cooldown', async () => {
    const verifier = make();
    expect(await verifier.verify(signJwt(keys.privateKey, cgPayload(now)))).not.toBeNull();
    server.publicPem = rotated.publicPem;
    const before = server.requests;
    // Inside the cooldown: the cached (old) key is used, no re-fetch.
    expect(await verifier.verify(signJwt(rotated.privateKey, cgPayload(now)))).toBeNull();
    expect(server.requests).toBe(before);
    now += 61_000;
    expect(await verifier.verify(signJwt(rotated.privateKey, cgPayload(now)))).not.toBeNull();
    expect(server.requests).toBe(before + 1);
    server.publicPem = keys.publicPem;
  });

  it('throws KeyFetchError when the key URL fails', async () => {
    const verifier = createCrazyGamesVerifier({
      keyUrl: 'http://127.0.0.1:9/publicKey.json',
      gameId: TEST_GAME_ID,
      fetch,
      now: () => now,
    });
    await expect(verifier.verify(signJwt(keys.privateKey, cgPayload(now)))).rejects.toThrow(
      KeyFetchError,
    );
  });
});
