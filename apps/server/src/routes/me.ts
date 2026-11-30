// GET /me and POST /me/equip (put on an owned mask, or null for the default).
import type { FastifyInstance } from 'fastify';
import { EquipRequest, type MeResponse } from '@one-job/shared';
import { requireUser } from '../auth/session';
import { loadMe, touchUser } from '../auth/users';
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
}
