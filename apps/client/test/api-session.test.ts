// T17: the typed API client (parses every answer with the shared schemas) and the session (a
// guest token on the first visit, magic-link sign-in, tokens shared between tabs).
import { describe, expect, it } from 'vitest';
import type { MeResponse, SessionResponse } from '@one-job/shared';
import { ApiError, createApi, type Api } from '../src/app/api';
import { SESSION_KEY, createSession, type SessionApi } from '../src/app/session';
import { memoryStore } from '../src/app/storage';

type Call = { url: string; method: string; auth: string | null; body: unknown };

function fakeFetch(answer: (c: Call) => { status: number; body?: unknown } | 'offline') {
  const calls: Call[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    const c: Call = {
      url,
      method: init.method ?? 'GET',
      auth: headers.Authorization ?? null,
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    };
    calls.push(c);
    const a = answer(c);
    if (a === 'offline') throw new TypeError('Failed to fetch');
    return new Response(a.body === undefined ? '' : JSON.stringify(a.body), { status: a.status });
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}

const me = (kind: MeResponse['kind'] = 'guest'): MeResponse => ({
  id: '6f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f',
  kind,
  displayName: kind === 'guest' ? 'Guest 1234' : 'Crew 0001',
  email: kind === 'guest' ? null : 'crew@example.com',
  friendCode: 'AB23CD',
  loot: 0,
  isFounder: false,
  inventory: [],
  equipped: { mask: null },
  nameChangeableAt: null,
});

describe('api', () => {
  it('sends the bearer token and parses the answer with the shared schema', async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: { friends: [] } }));
    const api = createApi({ baseUrl: 'http://api.test/', token: () => 'tok', fetch: fetchFn });
    expect(await api.friends()).toEqual({ friends: [] });
    expect(calls[0]).toMatchObject({
      url: 'http://api.test/friends',
      method: 'GET',
      auth: 'Bearer tok',
    });
  });

  it('builds board queries and posts JSON bodies', async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ status: 200, body: { lastTick: 60 } }));
    const api = createApi({ baseUrl: 'http://api.test', token: () => null, fetch: fetchFn });
    await api.chunk('run-1', { fromTick: 0, inputs: 'AAAA' });
    expect(calls[0]).toMatchObject({
      url: 'http://api.test/runs/ranked/run-1/chunk',
      method: 'POST',
      auth: null,
      body: { fromTick: 0, inputs: 'AAAA' },
    });
    await api.board(3, { scope: 'friends', around: 'me' }).catch(() => {});
    expect(calls[1]?.url).toBe('http://api.test/boards/3?scope=friends&around=me');
  });

  it('turns error bodies, bad answers and lost connections into ApiError', async () => {
    const answers: ({ status: number; body?: unknown } | 'offline')[] = [
      { status: 409, body: { error: 'shot_taken', message: 'once a week' } },
      { status: 200, body: { nope: true } },
      'offline',
      { status: 502 },
    ];
    const { fetchFn } = fakeFetch(() => answers.shift() ?? 'offline');
    const api = createApi({ baseUrl: 'http://api.test', token: () => null, fetch: fetchFn });
    const err = (p: Promise<unknown>) =>
      p.then(
        () => null,
        (e: unknown) => e as ApiError,
      );
    const taken = await err(api.rankedStart(0));
    expect(taken).toMatchObject({ status: 409, code: 'shot_taken', message: 'once a week' });
    expect(taken?.retryable).toBe(false);
    expect(await err(api.weekCurrent())).toMatchObject({ code: 'bad_response' });
    const lost = await err(api.active());
    expect(lost).toMatchObject({ status: 0, code: 'network' });
    expect(lost?.retryable).toBe(true);
    expect((await err(api.active()))?.retryable).toBe(true); // 502
  });
});

function sessionApi(o: { online?: boolean; known?: string[] } = {}) {
  const calls: string[] = [];
  let guests = 0;
  const offline = () => new ApiError(0, 'network');
  const api: SessionApi = {
    guest: async (): Promise<SessionResponse> => {
      calls.push('guest');
      if (o.online === false) throw offline();
      return { token: `guest-${++guests}`, user: me('guest') };
    },
    me: async (token?: string) => {
      calls.push(`me ${token}`);
      if (o.online === false) throw offline();
      if (!(o.known ?? []).includes(token ?? '')) throw new ApiError(401, 'unauthorized');
      return me(token?.startsWith('member') === true ? 'email' : 'guest');
    },
    magicStart: async () => {
      calls.push('magicStart');
      return { ok: true as const };
    },
    magicVerify: async () => {
      calls.push('magicVerify');
      return { token: 'member-1', user: me('email') };
    },
  };
  return { api: api as SessionApi & Partial<Api>, calls };
}

describe('session', () => {
  it('makes a guest on the first visit and keeps its token', async () => {
    const store = memoryStore();
    const { api, calls } = sessionApi();
    const s = createSession(api, store);
    expect((await s.ready())?.kind).toBe('guest');
    expect(store.getItem(SESSION_KEY)).toBe('guest-1');
    expect(s.isMember()).toBe(false);
    expect(calls).toEqual(['guest']);
  });

  it('reuses a stored token, and replaces one the server no longer accepts', async () => {
    const store = memoryStore();
    store.setItem(SESSION_KEY, 'member-9');
    const known = sessionApi({ known: ['member-9'] });
    expect((await createSession(known.api, store).ready())?.kind).toBe('email');
    expect(known.calls).toEqual(['me member-9']);

    const stale = sessionApi({ known: [] });
    const s = createSession(stale.api, store);
    await s.ready();
    expect(stale.calls).toEqual(['me member-9', 'guest']);
    expect(s.token()).toBe('guest-1');
  });

  it('keeps the token and plays offline when the server is out of reach', async () => {
    const store = memoryStore();
    store.setItem(SESSION_KEY, 'guest-7');
    const { api } = sessionApi({ online: false });
    const s = createSession(api, store);
    expect(await s.ready()).toBeNull();
    expect(s.token()).toBe('guest-7');
  });

  it('signs in with a magic link (merging the guest) and tells listeners', async () => {
    const store = memoryStore();
    const { api, calls } = sessionApi();
    const s = createSession(api, store);
    const seen: (string | null)[] = [];
    s.onChange((m) => seen.push(m?.kind ?? null));
    await s.verifyMagic('link-token-1234567890');
    expect(calls).toEqual(['guest', 'magicVerify']);
    expect(s.isMember()).toBe(true);
    expect(store.getItem(SESSION_KEY)).toBe('member-1');
    expect(seen).toEqual(['guest', 'email']);
  });

  it('adopts a token another tab stored', async () => {
    const { api } = sessionApi({ known: ['member-2'] });
    const s = createSession(api, memoryStore());
    await s.ready();
    expect((await s.adopt('member-2'))?.kind).toBe('email');
    expect(s.isMember()).toBe(true);
  });
});
