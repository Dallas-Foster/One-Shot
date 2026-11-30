// Entry point: `pnpm --filter @one-job/server dev` (reads apps/server/.env).
import { buildApp } from './app';
import { connectDb } from './db/client';
import { loadEnv } from './env';

const env = loadEnv();
const { db, close } = connectDb(env.DATABASE_URL);
const app = await buildApp({ env, db });

const shutdown = async () => {
  await app.close();
  await close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

await app.listen({ port: env.PORT, host: env.HOST });
