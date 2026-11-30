// Session JWTs on requests: `Authorization: Bearer <token>` (HS256, 30 days).
import type { FastifyRequest } from 'fastify';
import type { SessionResponse } from '@one-job/shared';
import { type AppContext, nowSeconds } from '../context';
import { HttpError } from '../http';
import { signSession, verifySession } from './jwt';
import { findUser, loadMe, type UserRow } from './users';

export function bearerToken(req: FastifyRequest): string | null {
  const header = req.headers.authorization;
  if (header === undefined) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}

/**
 * The signed-in user, or null when there is no valid session. A token for a deleted user
 * (e.g. a guest merged into an account) is invalid.
 */
export async function sessionUser(ctx: AppContext, req: FastifyRequest): Promise<UserRow | null> {
  const token = bearerToken(req);
  if (token === null) return null;
  const claims = verifySession(token, ctx.env.JWT_SECRET, nowSeconds(ctx));
  if (claims === null) return null;
  const user = await findUser(ctx.db, claims.sub);
  return user !== undefined && user.kind === claims.kind ? user : null;
}

/** Auth = "any": a guest or signed-in session. Throws 401 otherwise. */
export async function requireUser(ctx: AppContext, req: FastifyRequest): Promise<UserRow> {
  const user = await sessionUser(ctx, req);
  if (user === null) throw new HttpError(401, 'unauthorized');
  return user;
}

/** Auth = "signed-in": an email or CrazyGames account. Guests get 403, no session 401. */
export async function requireMember(ctx: AppContext, req: FastifyRequest): Promise<UserRow> {
  const user = await requireUser(ctx, req);
  if (user.kind === 'guest') throw new HttpError(403, 'forbidden', 'sign in first');
  return user;
}

/** The guest behind the request, if any: whose data a sign-in should merge. */
export async function currentGuest(ctx: AppContext, req: FastifyRequest): Promise<UserRow | null> {
  const user = await sessionUser(ctx, req);
  return user?.kind === 'guest' ? user : null;
}

export async function sessionResponse(ctx: AppContext, userId: string): Promise<SessionResponse> {
  const me = await loadMe(ctx.db, userId);
  if (me === null) throw new HttpError(500, 'internal', 'user vanished');
  return { token: signSession(me, ctx.env.JWT_SECRET, nowSeconds(ctx)), user: me };
}
