// Email magic links: 32 random bytes, stored only as a SHA-256 hash, 15 minutes, single use.
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { AppContext } from '../context';
import { magicLinks } from '../db/schema';
import { HttpError } from '../http';
import { mergeGuestInto } from './merge';
import { findExternalUser, findOrCreateUser, findUser, randomDisplayName } from './users';

export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function magicLinkUrl(appUrl: string, token: string): string {
  const url = new URL(appUrl);
  url.searchParams.set('magic', token);
  return url.toString();
}

/** Always succeeds from the caller's point of view, so it never reveals whether an email exists. */
export async function startMagicLink(ctx: AppContext, rawEmail: string): Promise<void> {
  const email = normalizeEmail(rawEmail);
  const token = randomBytes(32).toString('base64url');
  const existing = await findExternalUser(ctx.db, 'email', email);
  await ctx.db.insert(magicLinks).values({
    tokenHash: hashToken(token),
    userId: existing?.id ?? null,
    email,
    expiresAt: new Date(ctx.now() + MAGIC_LINK_TTL_MS),
  });
  const link = magicLinkUrl(ctx.env.APP_URL, token);
  await ctx.mailer.send({
    to: email,
    subject: 'Your ONE JOB sign-in link',
    text: `Sign in to ONE JOB:\n${link}\n\nThe link works once and expires in 15 minutes. If you did not ask for it, ignore this email.`,
    html: `<p>Sign in to ONE JOB:</p><p><a href="${link}">${link}</a></p><p>The link works once and expires in 15 minutes. If you did not ask for it, ignore this email.</p>`,
  });
}

/**
 * Exchanges a link token for the email account (created on first use) and merges `guest` into it.
 * Returns the account's user id.
 */
export async function verifyMagicLink(
  ctx: AppContext,
  token: string,
  guest: { id: string } | null,
  ip: string,
): Promise<string> {
  const tokenHash = hashToken(token);
  const now = new Date(ctx.now());
  const usable = and(
    eq(magicLinks.tokenHash, tokenHash),
    isNull(magicLinks.usedAt),
    gt(magicLinks.expiresAt, now),
  );
  const link = await ctx.db.query.magicLinks.findFirst({ where: usable });
  if (link === undefined) throw new HttpError(400, 'invalid_token', 'link is invalid or expired');

  const known =
    (link.userId !== null ? await findUser(ctx.db, link.userId) : undefined) ??
    (await findExternalUser(ctx.db, 'email', link.email));
  // Checked before the link is spent, so a refused sign-up can retry tomorrow with the same email.
  if (known === undefined && !ctx.accountLimiter.canCreate(ip, now.getTime())) {
    throw new HttpError(429, 'too_many_accounts');
  }

  return ctx.db.transaction(async (tx) => {
    const [claimed] = await tx.update(magicLinks).set({ usedAt: now }).where(usable).returning();
    if (claimed === undefined) throw new HttpError(400, 'invalid_token', 'link already used');
    const { user, created } =
      known !== undefined
        ? { user: known, created: false }
        : await findOrCreateUser(tx, {
            kind: 'email',
            externalId: link.email,
            email: link.email,
            displayName: randomDisplayName('Thief'),
          });
    if (created) ctx.accountLimiter.record(ip, now.getTime());
    if (guest !== null) await mergeGuestInto(tx, guest.id, user.id);
    return user.id;
  });
}
