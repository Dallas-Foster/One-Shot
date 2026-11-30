// GET /me (POST /me/equip arrives with the shop in T19).
import type { FastifyInstance } from 'fastify';
import type { MeResponse } from '@one-job/shared';
import { requireUser } from '../auth/session';
import { loadMe, touchUser } from '../auth/users';
import type { AppContext } from '../context';
import { HttpError } from '../http';

export function meRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/me', async (req): Promise<MeResponse> => {
    const user = await requireUser(ctx, req);
    await touchUser(ctx.db, user.id, new Date(ctx.now()));
    const me = await loadMe(ctx.db, user.id);
    if (me === null) throw new HttpError(401, 'unauthorized');
    return me;
  });
}
