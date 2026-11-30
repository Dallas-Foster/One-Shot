// Everything a route needs, passed explicitly so tests can swap the clock, mailer and fetch.
import type { AccountLimiter } from './auth/account-limit';
import type { CrazyGamesVerifier } from './auth/crazygames';
import type { Mailer } from './auth/mailer';
import type { Db } from './db/client';
import type { Env } from './env';

export interface AppContext {
  env: Env;
  db: Db;
  mailer: Mailer;
  /** Wall clock in milliseconds; tests move it forward. */
  now: () => number;
  accountLimiter: AccountLimiter;
  crazyGames: CrazyGamesVerifier;
}

export const nowSeconds = (ctx: Pick<AppContext, 'now'>) => Math.floor(ctx.now() / 1000);
