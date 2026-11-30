// POST /friends (add by 6-character friend code) and GET /friends (docs/spec-server.md).
// Signed-in only. A friendship is mutual at once: both players see each other on the friends
// board. Codes are 31^6 ≈ 887M, and adding is rate-limited per IP so they cannot be guessed.
import type { FastifyInstance } from 'fastify';
import {
  AddFriendRequest,
  MAX_FRIENDS,
  type AddFriendResponse,
  type FriendsResponse,
} from '@one-job/shared';
import { requireMember } from '../auth/session';
import type { AppContext } from '../context';
import { HttpError, parseBody } from '../http';
import {
  addFriendship,
  areFriends,
  countFriends,
  findMemberByCode,
  listFriends,
  lockUsers,
} from '../social/friends';

export const FRIENDS_RATE_LIMIT = { max: 20, timeWindow: '15 minutes' } as const;

export function friendRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.post(
    '/friends',
    { config: { rateLimit: FRIENDS_RATE_LIMIT } },
    async (req): Promise<AddFriendResponse> => {
      const user = await requireMember(ctx, req);
      const { code } = parseBody(AddFriendRequest, req.body);
      if (code === user.friendCode) {
        throw new HttpError(400, 'bad_request', 'that is your own code');
      }
      const target = await findMemberByCode(ctx.db, code);
      if (target === undefined) throw new HttpError(404, 'not_found', 'no crew has that code');
      const { id, ...friend } = target;
      const added = await ctx.db.transaction(async (tx) => {
        await lockUsers(tx, [user.id, id]);
        if (await areFriends(tx, user.id, id)) return false;
        const counts = await Promise.all([countFriends(tx, user.id), countFriends(tx, id)]);
        if (counts.some((n) => n >= MAX_FRIENDS)) {
          throw new HttpError(409, 'too_many_friends', `at most ${MAX_FRIENDS} friends`);
        }
        return addFriendship(tx, user.id, id);
      });
      return { friend, added };
    },
  );

  app.get('/friends', async (req): Promise<FriendsResponse> => {
    const user = await requireMember(ctx, req);
    return { friends: await listFriends(ctx.db, user.id) };
  });
}
