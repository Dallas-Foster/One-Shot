// Rebuilds the test database from drizzle/*.sql before the server tests run, so every run also
// proves the migrations apply cleanly to an empty database.
import postgres from 'postgres';
import { runMigrations } from '../db/migrate';
import { TEST_DATABASE_URL } from './db';

export default async function setup(): Promise<void> {
  const dbName = new URL(TEST_DATABASE_URL).pathname.slice(1);
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to wipe "${dbName}": TEST_DATABASE_URL must name a *_test database.`);
  }
  const sql = postgres(TEST_DATABASE_URL, { max: 1, onnotice: () => {}, connect_timeout: 5 });
  try {
    await sql`select 1`;
  } catch (err) {
    await sql.end({ timeout: 1 }).catch(() => {});
    throw new Error(
      `Server tests need Postgres at ${TEST_DATABASE_URL.replace(/:[^:@/]+@/, ':***@')}.\n` +
        `Start it with: docker compose up -d --wait db\n(${String(err)})`,
      { cause: err },
    );
  }
  await sql.unsafe('DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA IF EXISTS public CASCADE;');
  await sql.unsafe('CREATE SCHEMA public;');
  await sql.end();
  await runMigrations(TEST_DATABASE_URL);
}
