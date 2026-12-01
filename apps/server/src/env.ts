// Validated environment variables (docs/spec-server.md "Environment variables").
import { z } from 'zod';

const optional = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === '' ? undefined : v.trim()));

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(8787),
    HOST: z.string().default('127.0.0.1'),
    DATABASE_URL: z.url(),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    APP_URL: z.url().default('http://localhost:5173'),
    CLIENT_ORIGINS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((o) => o.trim())
          .filter((o) => o !== ''),
      ),
    TRUST_PROXY: bool,
    RESEND_API_KEY: optional,
    MAIL_FROM: optional,
    /** Where operational alerts go (e.g. the schedule is running out of new buildings). */
    ALERT_EMAIL: optional.pipe(z.email().optional()),
    CRAZYGAMES_PUBLIC_KEY_URL: z.url().default('https://sdk.crazygames.com/publicKey.json'),
    CRAZYGAMES_GAME_ID: optional,
    STRIPE_SECRET_KEY: optional,
    STRIPE_WEBHOOK_SECRET: optional,
    /** Stripe Tax works out sales tax / VAT at checkout; prices include it (turn on in Stripe first). */
    STRIPE_AUTOMATIC_TAX: bool,
    /** Product tax code sent with every item (default txcd_10201003, streamed video game items). */
    STRIPE_TAX_CODE: optional,
    SENTRY_DSN: optional,
    POSTHOG_KEY: optional,
    /** PostHog ingestion host (default the US cloud; EU projects: https://eu.i.posthog.com). */
    POSTHOG_HOST: optional,
    /** The deployed commit, for error reports (Railway sets RAILWAY_GIT_COMMIT_SHA). */
    RAILWAY_GIT_COMMIT_SHA: optional,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    // CrazyGames sign-in answers 503 until CRAZYGAMES_GAME_ID is set, so the site can launch first.
    const required = ['RESEND_API_KEY', 'MAIL_FROM'] as const;
    for (const key of required) {
      if (env[key] === undefined) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'required in production' });
      }
    }
    if (env.CLIENT_ORIGINS.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['CLIENT_ORIGINS'], message: 'required in production' });
    }
  });

export type Env = z.infer<typeof EnvSchema>;

/** Parses the environment, throwing one readable error that lists every bad variable. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = EnvSchema.safeParse(source);
  if (result.success) return result.data;
  const lines = result.error.issues.map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`);
  throw new Error(`Invalid environment:\n${lines.join('\n')}`);
}
