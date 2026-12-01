// Builds the Fastify app: CORS, rate limits, error bodies, routes. main.ts listens; tests inject.
import { randomInt } from 'node:crypto';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { createAccountLimiter } from './auth/account-limit';
import { createCrazyGamesVerifier } from './auth/crazygames';
import { mailerFromEnv } from './auth/mailer';
import type { AppContext } from './context';
import { originMatcher } from './cors';
import type { Db } from './db/client';
import type { Env } from './env';
import { installErrorHandler } from './http';
import { createServerTelemetry } from './telemetry';
import { createValidator } from './jobs/validate';
import { boardRoutes } from './routes/boards';
import { dryRoutes } from './routes/dry';
import { friendRoutes } from './routes/friends';
import { rankedRoutes } from './routes/ranked';
import { shopRoutes } from './routes/shop';
import { webhookRoutes } from './routes/webhooks';
import { createStripe } from './shop/stripe';
import { createBuildingCache } from './weeks/building-cache';
import { authRoutes } from './routes/auth';
import { meRoutes } from './routes/me';
import { weekRoutes } from './routes/weeks';

export const GLOBAL_RATE_LIMIT = { max: 120, timeWindow: '1 minute' } as const;

export interface BuildOptions {
  env: Env;
  db: Db;
  /** Overrides for tests; everything else is built from env. */
  overrides?: Partial<Omit<AppContext, 'env' | 'db'>> & { fetch?: typeof fetch };
  logger?: boolean;
}

export async function buildApp(options: BuildOptions): Promise<FastifyInstance> {
  return (await buildAppWithContext(options)).app;
}

/** The app plus the context its routes use (main.ts hands the mailer and clock to jobs). */
export async function buildAppWithContext(
  options: BuildOptions,
): Promise<{ app: FastifyInstance; ctx: AppContext }> {
  const { env, db, overrides = {} } = options;
  const app = Fastify({
    logger: options.logger ?? env.NODE_ENV !== 'test',
    trustProxy: env.TRUST_PROXY,
    bodyLimit: 1024 * 1024,
  });
  const fetchFn = overrides.fetch ?? fetch;
  const now = overrides.now ?? Date.now;
  const buildings = overrides.buildings ?? createBuildingCache(db);
  const telemetry =
    overrides.telemetry ??
    createServerTelemetry({
      sentryDsn: env.SENTRY_DSN,
      posthogKey: env.POSTHOG_KEY,
      posthogHost: env.POSTHOG_HOST,
      release: env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev',
      environment: env.NODE_ENV,
      fetchFn,
      now,
      onSendError: (err) => app.log.warn({ err }, 'telemetry send failed'),
    });
  const ctx: AppContext = {
    env,
    db,
    now,
    mailer: overrides.mailer ?? mailerFromEnv(env, fetchFn, (line) => app.log.info(line)),
    accountLimiter: overrides.accountLimiter ?? createAccountLimiter(),
    crazyGames:
      overrides.crazyGames ??
      createCrazyGamesVerifier({
        keyUrl: env.CRAZYGAMES_PUBLIC_KEY_URL,
        gameId: env.CRAZYGAMES_GAME_ID,
        fetch: fetchFn,
        now,
      }),
    buildings,
    randomSeed: overrides.randomSeed ?? (() => randomInt(1, 0x1_0000_0000)),
    validator:
      overrides.validator ?? createValidator({ db, buildings, now, log: app.log, telemetry }),
    stripe:
      overrides.stripe ??
      createStripe(env.STRIPE_SECRET_KEY, fetchFn, {
        automaticTax: env.STRIPE_AUTOMATIC_TAX,
        ...(env.STRIPE_TAX_CODE === undefined ? {} : { taxCode: env.STRIPE_TAX_CODE }),
        log: (msg) => app.log.warn(msg),
      }),
    telemetry,
  };
  // Closing the app (shutdown, end of a test) waits for a validation already under way.
  app.addHook('onClose', () => ctx.validator.idle());

  const allowed = originMatcher(env.CLIENT_ORIGINS);
  await app.register(cors, {
    origin: (origin, cb) => cb(null, origin !== undefined && allowed(origin)),
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  });
  await app.register(rateLimit, {
    global: true,
    ...GLOBAL_RATE_LIMIT,
    // Thrown by the plugin; installErrorHandler turns it into { error: 'rate_limited' }.
    errorResponseBuilder: (_req, context) =>
      Object.assign(new Error(`Too many requests; retry in ${context.after}`), {
        statusCode: context.statusCode,
      }),
  });
  installErrorHandler(app, (err, url) => telemetry.error(err, { url }));

  app.get('/health', () => ({ ok: true }));
  authRoutes(app, ctx);
  meRoutes(app, ctx);
  weekRoutes(app, ctx);
  rankedRoutes(app, ctx);
  dryRoutes(app, ctx);
  boardRoutes(app, ctx);
  friendRoutes(app, ctx);
  shopRoutes(app, ctx);
  webhookRoutes(app, ctx);
  return { app, ctx };
}
