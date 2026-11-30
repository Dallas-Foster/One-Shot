import { defineConfig } from 'vitest/config';

// Route tests share one Postgres database (one_job_test), so test files run one at a time.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    globalSetup: ['./src/test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
