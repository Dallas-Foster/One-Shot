// GET /me, POST /me/equip (put on an owned mask, or null for the default) and POST /me/name
// (choose the name shown on the boards: signed-in players, unique ignoring case, once a day).
import type { FastifyInstance } from 'fastify';
import { and, eq, ne, sql } from 'drizzle-orm';
import { EquipRequest, SetNameRequest, type MeResponse } from '@one-job/shared';
import { requireMember, requireUser } from '../auth/session';
import { loadMe, nameChangeableAt, touchUser } from '../auth/users';
import { isUniqueViolation } from '../db/client';
import { users } from '../db/schema';
import type { AppContext } from '../context';
import { HttpError, parseBody } from '../http';
import { equipMask } from '../shop/inventory';

export function meRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/me', async (req): Promise<MeResponse> => {
    const user = await requireUser(ctx, req);
    await touchUser(ctx.db, user.id, new Date(ctx.now()));
    const me = await loadMe(ctx.db, user.id);
    if (me === null) throw new HttpError(401, 'unauthorized');
    return me;
  });

  app.post('/me/equip', async (req): Promise<MeResponse> => {
    const user = await requireUser(ctx, req);
    const body = parseBody(EquipRequest, req.body);
    await equipMask(ctx.db, user.id, body.itemId);
    const me = await loadMe(ctx.db, user.id);
    if (me === null) throw new HttpError(401, 'unauthorized');
    return me;
  });

  app.post('/me/name', async (req): Promise<MeResponse> => {
    const user = await requireMember(ctx, req);
    const { name } = parseBody(SetNameRequest, req.body);
    const now = ctx.now();
    const wait = nameChangeableAt(user, now);
    if (wait !== null && name !== user.displayName) {
      const hours = Math.ceil((Date.parse(wait) - now) / 3_600_000);
      throw new HttpError(429, 'too_soon', `You can change your name again in ${hours} h.`);
    }
    if (name !== user.displayName) {
      // The unique index only covers chosen names; generated ones ("Thief 1234") must not clash either.
      const taken = await ctx.db
        .select({ id: users.id })
        .from(users)
        .where(and(sql`lower(${users.displayName}) = lower(${name})`, ne(users.id, user.id)))
        .limit(1);
      if (taken.length > 0) throw new HttpError(409, 'name_taken', 'That name is taken.');
      try {
        await ctx.db
          .update(users)
          .set({ displayName: name, nameSetAt: new Date(now) })
          .where(eq(users.id, user.id));
      } catch (err) {
        if (isUniqueViolation(err)) throw new HttpError(409, 'name_taken', 'That name is taken.');
        throw err;
      }
    }
    const me = await loadMe(ctx.db, user.id);
    if (me === null) throw new HttpError(401, 'unauthorized');
    const after = await ctx.db.query.users.findFirst({ where: eq(users.id, user.id) });
    return { ...me, nameChangeableAt: after === undefined ? null : nameChangeableAt(after, now) };
  });
}
