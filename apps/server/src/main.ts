// Entry point: `pnpm --filter @one-job/server dev` (reads apps/server/.env).
import { buildAppWithContext } from './app';
import { connectDb } from './db/client';
import { loadEnv } from './env';
import { createRotation } from './jobs/rotate';
import { every } from './jobs/scheduler';
import { syncCatalog } from './shop/catalog-sync';

const MINUTE_MS = 60_000;

const env = loadEnv();
const { db, close } = connectDb(env.DATABASE_URL);
// Inventory and purchases reference the items table: keep it in step with the shared catalog.
await syncCatalog(db);
const { app, ctx } = await buildAppWithContext({ env, db });

const rotation = createRotation({
  db,
  now: ctx.now,
  mailer: ctx.mailer,
  alertEmail: env.ALERT_EMAIL,
  log: app.log,
  validator: ctx.validator,
});

await app.listen({ port: env.PORT, host: env.HOST });
const rotating = every(
  MINUTE_MS,
  () => rotation.run(),
  (err) => {
    app.log.error({ err }, 'rotation job failed');
    ctx.telemetry.error(err, { job: 'rotation' });
  },
);
// Business events go out in batches; crashes are reported before the process gives up.
const flushing = setInterval(() => void ctx.telemetry.flush(), 30_000);
process.on('unhandledRejection', (err) => {
  app.log.error({ err }, 'unhandled rejection');
  ctx.telemetry.error(err, { kind: 'unhandledRejection' });
});

const shutdown = async () => {
  clearInterval(flushing);
  await ctx.telemetry.flush();
  await rotating.stop();
  await app.close();
  await close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
