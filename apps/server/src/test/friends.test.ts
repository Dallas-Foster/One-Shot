// POST /friends and GET /friends (T17). Acceptance: two accounts see each other on the friends
// board.
import { describe, expect, it } from 'vitest';
import {
  AddFriendResponse,
  BoardResponse,
  FriendsResponse,
  MAX_FRIENDS,
  MeResponse,
} from '@one-job/shared';
import { createGuest, findOrCreateUser } from '../auth/users';
import { friendships, practiceBests } from '../db/schema';
import { bearer, newGuest, useTestApp } from './helpers';
import { expectError, player, seedTinyWeek, type Player } from './ranked-helpers';

const t = useTestApp();

const add = (p: Player, code: string) => p.post('/friends', { code });
const friendsOf = async (p: Player) =>
  FriendsResponse.parse((await p.get('/friends')).json()).friends;

describe('friends', () => {
  it('adds by code both ways, and both crews see each other on the friends board', async () => {
    await seedTinyWeek(t);
    const ana = await player(t, 'ana@example.com');
    const bo = await player(t, 'bo@example.com');
    const boCode = MeResponse.parse((await bo.get('/me')).json()).friendCode;

    const res = await add(ana, boCode.toLowerCase());
    expect(res.statusCode, res.body).toBe(200);
    const body = AddFriendResponse.parse(res.json());
    expect(body).toEqual({
      added: true,
      friend: {
        displayName: bo.user.displayName,
        friendCode: boCode,
        isFounder: false,
        mask: null,
      },
    });
    expect((await friendsOf(ana)).map((f) => f.friendCode)).toEqual([boCode]);
    expect((await friendsOf(bo)).map((f) => f.friendCode)).toEqual([ana.user.friendCode]);

    // Each has a practice best this week (what dry runs submit).
    await t.db.insert(practiceBests).values([
      { userId: ana.user.id, weekId: 1, score: 900, ticks: 700, inputs: 'AA==' },
      { userId: bo.user.id, weekId: 1, score: 1200, ticks: 800, inputs: 'AA==' },
    ]);
    for (const me of [ana, bo]) {
      const b = BoardResponse.parse((await me.get('/boards/1?scope=friends&around=me')).json());
      expect(b.total).toBe(2);
      expect(b.top.map((e) => [e.displayName, e.me])).toEqual([
        [bo.user.displayName, me === bo],
        [ana.user.displayName, me === ana],
      ]);
    }
  });

  it('answers a repeat add without duplicating the friendship', async () => {
    const ana = await player(t, 'ana2@example.com');
    const bo = await player(t, 'bo2@example.com');
    expect(AddFriendResponse.parse((await add(ana, bo.user.friendCode)).json()).added).toBe(true);
    expect(AddFriendResponse.parse((await add(ana, bo.user.friendCode)).json()).added).toBe(false);
    expect(AddFriendResponse.parse((await add(bo, ana.user.friendCode)).json()).added).toBe(false);
    expect(await t.db.select().from(friendships)).toHaveLength(2);
  });

  it('refuses your own code, unknown codes, guest codes and bad input', async () => {
    const ana = await player(t, 'ana3@example.com');
    expectError(await add(ana, ana.user.friendCode), 400, 'bad_request');
    const guest = await createGuest(t.db);
    expectError(await add(ana, guest.friendCode), 404, 'not_found');
    const unused = ana.user.friendCode === 'ZZZZZZ' ? 'YYYYYY' : 'ZZZZZZ';
    expectError(await add(ana, unused), 404, 'not_found');
    expectError(await add(ana, 'AB01CD'), 400, 'bad_request');
    expectError(await ana.post('/friends', {}), 400, 'bad_request');
  });

  it('is for signed-in crews only', async () => {
    const g = await newGuest(t.app);
    const headers = bearer(g.token);
    const post = await t.app.inject({
      method: 'POST',
      url: '/friends',
      headers,
      payload: { code: 'ABCDEF' },
    });
    expectError(post, 403, 'forbidden');
    expectError(await t.app.inject({ method: 'GET', url: '/friends', headers }), 403, 'forbidden');
    expectError(await t.app.inject({ method: 'GET', url: '/friends' }), 401, 'unauthorized');
  });

  it(`caps a friend list at ${MAX_FRIENDS}`, async () => {
    const ana = await player(t, 'ana4@example.com');
    const rows = [];
    for (let i = 0; i < MAX_FRIENDS; i++) {
      const { user } = await findOrCreateUser(t.db, {
        kind: 'email',
        externalId: `filler${i}@example.com`,
        email: `filler${i}@example.com`,
        displayName: `Filler ${i}`,
      });
      rows.push(
        { userId: ana.user.id, friendId: user.id },
        { userId: user.id, friendId: ana.user.id },
      );
    }
    await t.db.insert(friendships).values(rows);
    const bo = await player(t, 'bo4@example.com');
    expectError(await add(ana, bo.user.friendCode), 409, 'too_many_friends');
    expectError(await add(bo, ana.user.friendCode), 409, 'too_many_friends');
  });
});
