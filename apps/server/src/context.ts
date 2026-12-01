// Everything a route needs, passed explicitly so tests can swap the clock, mailer and fetch.
import type { AccountLimiter } from './auth/account-limit';
import type { CrazyGamesVerifier } from './auth/crazygames';
import type { Mailer } from './auth/mailer';
import type { Db } from './db/client';
import type { Env } from './env';
import type { Validator } from './jobs/validate';
import type { StripeApi } from './shop/stripe';
import type { ServerTelemetry } from './telemetry';
import type { BuildingCache } from './weeks/building-cache';

export interface AppContext {
  env: Env;
  db: Db;
  mailer: Mailer;
  /** Wall clock in milliseconds; tests move it forward. */
  now: () => number;
  accountLimiter: AccountLimiter;
  crazyGames: CrazyGamesVerifier;
  /** Stored building versions, parsed once per process. */
  buildings: BuildingCache;
  /** Seed for a new ranked run: a uniform uint32 other than 0. Tests pin it. */
  randomSeed: () => number;
  /** Re-simulates finished ranked runs (kicked by /finish, drained by the rotation job). */
  validator: Validator;
  /** Stripe Checkout (REST over fetch); tests swap in a fake. */
  stripe: StripeApi;
  /** Error reports and business events (Sentry, PostHog); off without their keys. */
  telemetry: ServerTelemetry;
}

export const nowSeconds = (ctx: Pick<AppContext, 'now'>) => Math.floor(ctx.now() / 1000);
