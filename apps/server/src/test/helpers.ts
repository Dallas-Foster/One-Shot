// Shared setup for route tests: a fresh app per test against the one_job_test database.
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { sql } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { SessionResponse } from '@one-job/shared';
import { buildAppWithContext, type BuildOptions } from '../app';
import type { MailMessage } from '../auth/mailer';
import { connectDb, type Db, type DbHandle } from '../db/client';
import type { AppContext } from '../context';
import { ALL_TABLES } from '../db/schema';
import { syncCatalog } from '../shop/catalog-sync';
import { loadEnv, type Env } from '../env';
import { TEST_DATABASE_URL } from './db';

export const TEST_START_MS = Date.UTC(2026, 10, 30, 12, 0, 0);
export const TEST_GAME_ID = 'one-job-test-game';

export function testEnv(overrides: Record<string, string> = {}): Env {
  return loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DATABASE_URL,
    JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
    APP_URL: 'http://localhost:5173',
    CLIENT_ORIGINS: 'http://localhost:5173,https://*.crazygames.com',
    CRAZYGAMES_GAME_ID: TEST_GAME_ID,
    ...overrides,
  });
}

export interface TestHarness {
  app: FastifyInstance;
  /** The context this test's app routes use (validator, building cache, …). */
  ctx: AppContext;
  db: Db;
  mail: MailMessage[];
  clock: { now: number };
  /** Replaces this test's app (e.g. different env or overrides). */
  rebuild(options?: Partial<Omit<BuildOptions, 'db'>>): Promise<FastifyInstance>;
}

/**
 * Registers hooks: one DB connection per file, tables truncated and a new app built before
 * every test (fresh rate limits, account limiter and clock).
 */
export function useTestApp(defaults: Partial<Omit<BuildOptions, 'db'>> = {}): TestHarness {
  let handle: DbHandle | undefined;
  const h = { mail: [] as MailMessage[], clock: { now: TEST_START_MS } } as TestHarness;

  h.rebuild = async (options = {}) => {
    await h.app?.close();
    const merged = { ...defaults, ...options };
    const built = await buildAppWithContext({
      env: merged.env ?? testEnv(),
      db: h.db,
      logger: false,
      overrides: {
        now: () => h.clock.now,
        mailer: { send: (m) => (h.mail.push(m), Promise.resolve()) },
        ...merged.overrides,
      },
    });
    h.app = built.app;
    h.ctx = built.ctx;
    return h.app;
  };

  beforeAll(() => {
    handle = connectDb(TEST_DATABASE_URL, { max: 4 });
    h.db = handle.db;
  });
  beforeEach(async () => {
    await h.db.execute(sql`TRUNCATE ${ALL_TABLES} RESTART IDENTITY CASCADE`);
    await syncCatalog(h.db);
    h.mail.length = 0;
    h.clock.now = TEST_START_MS;
    await h.rebuild();
  });
  afterEach(async () => {
    await h.app?.close();
  });
  afterAll(async () => {
    await handle?.close();
  });
  return h;
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

export function session(res: LightMyRequestResponse): SessionResponse {
  if (res.statusCode !== 200) throw new Error(`expected 200, got ${res.statusCode}: ${res.body}`);
  return SessionResponse.parse(res.json());
}

export async function newGuest(app: FastifyInstance, ip = '10.0.0.1'): Promise<SessionResponse> {
  return session(await app.inject({ method: 'POST', url: '/auth/guest', remoteAddress: ip }));
}

let memberIp = 0;

/** A signed-in (email) account, made through the magic-link flow from its own IP. */
export async function newMember(h: TestHarness, email: string): Promise<SessionResponse> {
  const remoteAddress = `10.9.${Math.trunc(memberIp / 250)}.${(memberIp++ % 250) + 1}`;
  const start = await h.app.inject({
    method: 'POST',
    url: '/auth/magic/start',
    payload: { email },
    remoteAddress,
  });
  if (start.statusCode !== 200) throw new Error(`magic start: ${start.body}`);
  return session(
    await h.app.inject({
      method: 'POST',
      url: '/auth/magic/verify',
      payload: { token: lastMagicToken(h.mail) },
      remoteAddress,
    }),
  );
}

/** Pulls the token out of the last magic-link email. */
export function lastMagicToken(mail: MailMessage[]): string {
  const text = mail.at(-1)?.text ?? '';
  const match = /[?&]magic=([A-Za-z0-9_-]+)/.exec(text);
  if (match?.[1] === undefined) throw new Error(`no magic link in: ${text}`);
  return match[1];
}

// --- CrazyGames: a local key server and token signer -------------------------------------

export function rsaKeys(): { privateKey: KeyObject; publicPem: string } {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { privateKey, publicPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() };
}

export function signJwt(
  privateKey: KeyObject,
  payload: Record<string, unknown>,
  header: Record<string, unknown> = { alg: 'RS256', typ: 'JWT' },
): string {
  const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const input = `${enc(header)}.${enc(payload)}`;
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`;
}

export interface KeyServer {
  url: string;
  /** PEM served as { publicKey }. */
  publicPem: string;
  requests: number;
  close(): Promise<void>;
}

/** Serves `{ "publicKey": "<PEM>" }` like https://sdk.crazygames.com/publicKey.json. */
export async function startKeyServer(publicPem: string): Promise<KeyServer> {
  const state = { publicPem, requests: 0 } as KeyServer;
  const server: Server = createServer((_req, res) => {
    state.requests++;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ publicKey: state.publicPem }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  state.url = `http://127.0.0.1:${port}/publicKey.json`;
  state.close = () => new Promise((resolve) => server.close(() => resolve()));
  return state;
}

export function cgPayload(nowMs: number, extra: Record<string, unknown> = {}) {
  const iat = Math.floor(nowMs / 1000);
  return {
    userId: 'cg-user-1',
    gameId: TEST_GAME_ID,
    username: 'NightOwl',
    profilePictureUrl: 'https://images.example/avatar.png',
    iat,
    exp: iat + 3600,
    ...extra,
  };
}
