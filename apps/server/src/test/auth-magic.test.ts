import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { ErrorResponse, MeResponse } from '@one-job/shared';
import { hashToken, MAGIC_LINK_TTL_MS } from '../auth/magic';
import {
  buildings,
  equipped,
  inventory,
  items,
  magicLinks,
  practiceBests,
  rewardClaims,
  users,
  weeks,
} from '../db/schema';
import { bearer, lastMagicToken, newGuest, session, useTestApp } from './helpers';

const t = useTestApp();

const start = (email: string, ip = '10.0.0.1') =>
  t.app.inject({ method: 'POST', url: '/auth/magic/start', payload: { email }, remoteAddress: ip });

const verify = (token: string, headers: Record<string, string> = {}, ip = '10.0.0.1') =>
  t.app.inject({
    method: 'POST',
    url: '/auth/magic/verify',
    payload: { token },
    headers,
    remoteAddress: ip,
  });

describe('POST /auth/magic/start', () => {
  it('emails a single link and stores only its hash', async () => {
    const res = await start('  Crew@Example.COM ');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    expect(t.mail).toHaveLength(1);
    expect(t.mail[0]?.to).toBe('crew@example.com');
    expect(t.mail[0]?.text).toContain('http://localhost:5173/?magic=');
    const token = lastMagicToken(t.mail);
    const rows = await t.db.select().from(magicLinks);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).toBe(hashToken(token));
    expect(rows[0]?.tokenHash).not.toContain(token);
    expect(rows[0]?.expiresAt.getTime()).toBe(t.clock.now + MAGIC_LINK_TTL_MS);
  });

  it('rejects invalid emails', async () => {
    const res = await start('not-an-email');
    expect(res.statusCode).toBe(400);
    expect(ErrorResponse.parse(res.json()).error).toBe('bad_request');
    expect(t.mail).toHaveLength(0);
  });

  it('is rate-limited per IP', async () => {
    for (let i = 0; i < 5; i++) expect((await start(`c${i}@example.com`)).statusCode).toBe(200);
    expect((await start('c6@example.com')).statusCode).toBe(429);
  });
});

describe('POST /auth/magic/verify', () => {
  it('creates the email account once and signs in again with a new link', async () => {
    await start('crew@example.com');
    const first = session(await verify(lastMagicToken(t.mail)));
    expect(first.user.kind).toBe('email');
    expect(first.user.email).toBe('crew@example.com');
    expect(first.user.displayName).toMatch(/^Thief \d{4}$/);

    await start('CREW@example.com');
    const second = session(await verify(lastMagicToken(t.mail)));
    expect(second.user.id).toBe(first.user.id);
    expect(await t.db.select().from(users)).toHaveLength(1);

    const me = await t.app.inject({ method: 'GET', url: '/me', headers: bearer(second.token) });
    expect(MeResponse.parse(me.json()).email).toBe('crew@example.com');
  });

  it('works once only', async () => {
    await start('crew@example.com');
    const token = lastMagicToken(t.mail);
    expect((await verify(token)).statusCode).toBe(200);
    const again = await verify(token);
    expect(again.statusCode).toBe(400);
    expect(ErrorResponse.parse(again.json()).error).toBe('invalid_token');
  });

  it('expires after 15 minutes', async () => {
    await start('crew@example.com');
    t.clock.now += MAGIC_LINK_TTL_MS;
    const res = await verify(lastMagicToken(t.mail));
    expect(res.statusCode).toBe(400);
    expect(ErrorResponse.parse(res.json()).error).toBe('invalid_token');
  });

  it('rejects unknown tokens', async () => {
    const res = await verify('A'.repeat(43));
    expect(res.statusCode).toBe(400);
  });

  it('refuses a 4th new account from one IP in a day without spending the link', async () => {
    for (let i = 0; i < 3; i++) {
      await start(`crew${i}@example.com`, `10.9.0.${i}`);
      session(await verify(lastMagicToken(t.mail), {}, '10.9.9.9'));
    }
    await start('crew3@example.com', '10.9.0.3');
    const token = lastMagicToken(t.mail);
    const refused = await verify(token, {}, '10.9.9.9');
    expect(refused.statusCode).toBe(429);
    expect(ErrorResponse.parse(refused.json()).error).toBe('too_many_accounts');
    // Existing accounts can still sign in from that IP...
    await start('crew0@example.com', '10.9.0.4');
    session(await verify(lastMagicToken(t.mail), {}, '10.9.9.9'));
    // ...and the refused link still works from elsewhere.
    session(await verify(token, {}, '10.8.8.8'));
  });

  it('merges the guest: loot, best practice runs, inventory, equipped mask, reward claims', async () => {
    await t.db.insert(items).values([
      { id: 'mask-fox', kind: 'mask', name: 'Fox', lootCost: 500 },
      { id: 'mask-owl', kind: 'mask', name: 'Owl', lootCost: 500 },
    ]);
    await t.db.insert(buildings).values({ id: 'b1', version: 1, name: 'B1', json: {} });
    const week = (id: number) => ({
      id,
      buildingId: 'b1',
      buildingVersion: 1,
      startsAt: new Date(0),
      rankedOpensAt: new Date(0),
      rankedClosesAt: new Date(0),
    });
    await t.db.insert(weeks).values([week(1), week(2), week(3)]);

    // An existing email account with some progress.
    await start('crew@example.com');
    const account = session(await verify(lastMagicToken(t.mail))).user;
    await t.db.update(users).set({ loot: 100 }).where(eq(users.id, account.id));
    await t.db.insert(practiceBests).values([
      { userId: account.id, weekId: 1, score: 900, ticks: 500, inputs: 'acct1' },
      { userId: account.id, weekId: 2, score: 300, ticks: 500, inputs: 'acct2' },
    ]);
    await t.db
      .insert(inventory)
      .values({ userId: account.id, itemId: 'mask-fox', source: 'grant' });
    await t.db.insert(rewardClaims).values({ userId: account.id, day: '2026-11-30', count: 1 });

    // A guest on this device with its own progress.
    const guest = await newGuest(t.app);
    const g = guest.user.id;
    await t.db.update(users).set({ loot: 250 }).where(eq(users.id, g));
    await t.db.insert(practiceBests).values([
      { userId: g, weekId: 1, score: 400, ticks: 100, inputs: 'guest1' },
      { userId: g, weekId: 2, score: 800, ticks: 600, inputs: 'guest2' },
      { userId: g, weekId: 3, score: 50, ticks: 60, inputs: 'guest3' },
    ]);
    await t.db.insert(inventory).values([
      { userId: g, itemId: 'mask-fox', source: 'loot' },
      { userId: g, itemId: 'mask-owl', source: 'loot' },
    ]);
    await t.db.insert(equipped).values({ userId: g, slot: 'mask', itemId: 'mask-owl' });
    await t.db.insert(rewardClaims).values({ userId: g, day: '2026-11-30', count: 2 });

    await start('crew@example.com');
    const merged = session(await verify(lastMagicToken(t.mail), bearer(guest.token)));

    expect(merged.user.id).toBe(account.id);
    expect(merged.user.loot).toBe(350);
    expect(merged.user.inventory.map((i) => [i.itemId, i.source]).sort()).toEqual([
      ['mask-fox', 'grant'],
      ['mask-owl', 'loot'],
    ]);
    expect(merged.user.equipped.mask).toBe('mask-owl');
    const bests = await t.db
      .select()
      .from(practiceBests)
      .where(eq(practiceBests.userId, account.id))
      .orderBy(practiceBests.weekId);
    expect(bests.map((b) => [b.weekId, b.score, b.inputs])).toEqual([
      [1, 900, 'acct1'],
      [2, 800, 'guest2'],
      [3, 50, 'guest3'],
    ]);
    const [claims] = await t.db
      .select()
      .from(rewardClaims)
      .where(eq(rewardClaims.userId, account.id));
    expect(claims?.count).toBe(3);

    // The guest is gone and its token no longer works.
    expect(await t.db.select().from(users).where(eq(users.id, g))).toHaveLength(0);
    const stale = await t.app.inject({ method: 'GET', url: '/me', headers: bearer(guest.token) });
    expect(stale.statusCode).toBe(401);
  });

  it('a signed-in bearer token is never merged', async () => {
    await start('a@example.com');
    const a = session(await verify(lastMagicToken(t.mail)));
    await t.db.update(users).set({ loot: 500 }).where(eq(users.id, a.user.id));
    await start('b@example.com');
    const b = session(await verify(lastMagicToken(t.mail), bearer(a.token)));
    expect(b.user.loot).toBe(0);
    expect(await t.db.select().from(users).where(eq(users.id, a.user.id))).toHaveLength(1);
  });
});
