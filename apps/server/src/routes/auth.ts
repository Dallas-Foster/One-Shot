// POST /auth/guest, /auth/magic/start, /auth/magic/verify, /auth/crazygames.
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  CrazyGamesAuthRequest,
  MagicStartRequest,
  MagicVerifyRequest,
  type OkResponse,
  type SessionResponse,
} from '@one-job/shared';
import { KeyFetchError } from '../auth/crazygames';
import { startMagicLink, verifyMagicLink } from '../auth/magic';
import { mergeGuestInto } from '../auth/merge';
import { currentGuest, sessionResponse } from '../auth/session';
import { createGuest, findExternalUser, findOrCreateUser, randomDisplayName } from '../auth/users';
import type { AppContext } from '../context';
import { users } from '../db/schema';
import { HttpError, parseBody } from '../http';

/** Per-IP limits on top of the global one (docs/spec-server.md: guest is "Rate-limited per IP"). */
export const AUTH_RATE_LIMITS = {
  guest: { max: 10, timeWindow: '1 hour' },
  magicStart: { max: 5, timeWindow: '15 minutes' },
  magicVerify: { max: 20, timeWindow: '15 minutes' },
  crazygames: { max: 30, timeWindow: '15 minutes' },
} as const;

const MAX_DISPLAY_NAME = 32;

export function authRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.post(
    '/auth/guest',
    { config: { rateLimit: AUTH_RATE_LIMITS.guest } },
    async (): Promise<SessionResponse> => {
      const guest = await createGuest(ctx.db);
      return sessionResponse(ctx, guest.id);
    },
  );

  app.post(
    '/auth/magic/start',
    { config: { rateLimit: AUTH_RATE_LIMITS.magicStart } },
    async (req): Promise<OkResponse> => {
      const { email } = parseBody(MagicStartRequest, req.body);
      await startMagicLink(ctx, email);
      return { ok: true };
    },
  );

  app.post(
    '/auth/magic/verify',
    { config: { rateLimit: AUTH_RATE_LIMITS.magicVerify } },
    async (req): Promise<SessionResponse> => {
      const { token } = parseBody(MagicVerifyRequest, req.body);
      const guest = await currentGuest(ctx, req);
      const userId = await verifyMagicLink(ctx, token, guest, req.ip);
      return sessionResponse(ctx, userId);
    },
  );

  app.post(
    '/auth/crazygames',
    { config: { rateLimit: AUTH_RATE_LIMITS.crazygames } },
    async (req): Promise<SessionResponse> => {
      const { token } = parseBody(CrazyGamesAuthRequest, req.body);
      const userId = await crazyGamesSignIn(ctx, req, token);
      return sessionResponse(ctx, userId);
    },
  );
}

/** Verifies the token, upserts the CrazyGames user (keeping its name in sync) and merges a guest. */
async function crazyGamesSignIn(
  ctx: AppContext,
  req: FastifyRequest,
  token: string,
): Promise<string> {
  if (ctx.env.CRAZYGAMES_GAME_ID === undefined) {
    throw new HttpError(503, 'not_configured', 'CRAZYGAMES_GAME_ID is not set');
  }
  let cg;
  try {
    cg = await ctx.crazyGames.verify(token);
  } catch (err) {
    if (err instanceof KeyFetchError) throw new HttpError(503, 'upstream_unavailable', err.message);
    throw err;
  }
  if (cg === null) throw new HttpError(401, 'invalid_token');

  const nowMs = ctx.now();
  const known = await findExternalUser(ctx.db, 'crazygames', cg.userId);
  if (known === undefined && !ctx.accountLimiter.canCreate(req.ip, nowMs)) {
    throw new HttpError(429, 'too_many_accounts');
  }
  const guest = await currentGuest(ctx, req);
  const name = cg.username.slice(0, MAX_DISPLAY_NAME);

  return ctx.db.transaction(async (tx) => {
    const { user, created } = await findOrCreateUser(tx, {
      kind: 'crazygames',
      externalId: cg.userId,
      email: null,
      displayName: name !== '' ? name : randomDisplayName('Thief'),
    });
    if (created) ctx.accountLimiter.record(req.ip, nowMs);
    // The portal name follows CrazyGames until the player chooses their own (POST /me/name).
    else if (name !== '' && name !== user.displayName && user.nameSetAt === null) {
      await tx.update(users).set({ displayName: name }).where(eq(users.id, user.id));
    }
    if (guest !== null) await mergeGuestInto(tx, guest.id, user.id);
    return user.id;
  });
}
