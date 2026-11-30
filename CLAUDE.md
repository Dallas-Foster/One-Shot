# ONE JOB — rules for AI assistants

Weekly browser heist: unlimited dry runs, ONE ranked shot per player per week. Desktop browser only.
Read docs/brief.md first, then the spec for the area you are changing (docs/spec-*.md).

## Stack
TypeScript strict everywhere. pnpm workspaces. packages/sim (pure rules), packages/shared (types, zod, catalog),
apps/client (Vite + Three.js, plain HTML/CSS UI), apps/server (Fastify + Drizzle + Postgres). Tests: Vitest; one Playwright smoke test.

## Hard rules
1. packages/sim is deterministic: integers only, Math.trunc for division, no Math.random/sin/cos/sqrt/atan2/pow,
   no Date/performance, no DOM, no dependencies. Use fixed.ts tables and rng.ts. Iterate arrays in order.
2. Never change constants.ts values, golden fixtures, or building JSON to make a test pass. Stop and ask.
3. Never add a dependency without saying why and asking first.
4. Every new sim function gets unit tests in the same change. Run `pnpm test` and `pnpm typecheck` before saying you are done.
5. The client never decides outcomes: it sends inputs and renders getView(). The server re-simulates ranked runs.
6. No ads during any run, the walk-in, or ranked results. Rewarded ads never affect ranked score. (docs/spec-money.md)
7. All API shapes come from packages/shared/src/schemas.ts. No `any`.
8. Keep files under ~300 lines; split by responsibility.
9. Original content only: no real brands, logos, characters or console UI.

## Commands
pnpm dev (client + server), pnpm test, pnpm typecheck, pnpm lint, pnpm build:maps, pnpm build:content, pnpm db:migrate, pnpm db:seed

## Done means
Tests pass, types pass, the ticket's acceptance check in docs works, and you list what you changed and anything left open.
