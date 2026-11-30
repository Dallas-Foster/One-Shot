# Server spec (`apps/server`)

> Source: ONE JOB — MVP build plan, section 9 (2026-11-28). Keep this file in sync with the plan.

One small Node process serves the API, runs the Monday rotation and validates every ranked run. It is the only source of truth for shots, scores, inventory and purchases.

## API endpoints

All JSON; request and response shapes are zod schemas in `packages/shared/src/schemas.ts`. Auth = `Authorization: Bearer <session JWT>` (HS256, 30-day expiry).

| Method + path | Auth | Purpose |
| --- | --- | --- |
| `POST /auth/guest` | none | Create a guest user; returns session token. Rate-limited per IP |
| `POST /auth/magic/start` | none | Email a sign-in link (Resend); link expires in 15 minutes |
| `POST /auth/magic/verify` | none | Exchange link token for a session; merges the current guest's practice data and Loot |
| `POST /auth/crazygames` | none | Body: CrazyGames user token. Verify the JWT signature with CrazyGames' public key, upsert the user, return a session |
| `GET /week/current` | any | Week number, building id and version, unlocked floors, ranked window open/closed, server time, crews-gone-in count, #1 take |
| `GET /building/:weekId` | any | Building JSON containing only floors unlocked so far |
| `POST /runs/dry` | any | Submit a dry-run result (score, ticks, inputs); updates practice best if higher. Light check: re-simulate only if it would top the practice board |
| `POST /runs/ranked/start` | signed-in | Body: entry index. Fails if outside the window or a shot already exists for this user and week. Creates the run with a server seed; **the shot is spent** |
| `POST /runs/ranked/:id/chunk` | owner | Body: fromTick, encoded inputs. Appends in order; rejects gaps or overlaps |
| `GET /runs/ranked/active` | signed-in | Returns any started, unfinished ranked run with its stored inputs (for crash resume) |
| `POST /runs/ranked/:id/finish` | owner | Body: claimed score, ticks, final hash. Marks finished, queues validation, returns provisional rank |
| `GET /boards/:weekId?scope=global\|friends\|practice&around=me` | any | Top 10 + the 5 above and below the caller |
| `GET /results/:weekId/me` | signed-in | Validated score, final rank, splits vs the player above and #1 (debrief data) |
| `POST /friends` / `GET /friends` | signed-in | Add by 6-character friend code / list friends |
| `GET /shop/catalog` | any | Items with real-money prices and Loot costs |
| `POST /shop/buy-with-loot` | signed-in | Spend Loot on an earnable item (transactional) |
| `POST /shop/checkout` | signed-in, site build | Create a Stripe Checkout session for an item or the Founder Pack; returns the URL |
| `POST /webhooks/stripe` | Stripe signature | On `checkout.session.completed`: record the purchase and grant items (idempotent by session id) |
| `POST /rewards/claim` | any | Body: placement (`loot`). Grants +100 Loot; max 3 per user per UTC day |
| `GET /me` / `POST /me/equip` | any | Profile, Loot balance, inventory, equipped mask; equip an owned item |

## Database schema (Drizzle, Postgres)

| Table | Columns (key ones) |
| --- | --- |
| `users` | id (uuid), kind (`guest`, `email`, `crazygames`), external_id (unique per kind), email, display_name, friend_code (unique), loot (int), is_founder (bool), created_at, last_seen_at |
| `magic_links` | token_hash, user_id or email, expires_at, used_at |
| `buildings` | id, version, name, json (jsonb), created_at |
| `weeks` | id (int, week number), building_id, starts_at (Mon 00:00 UTC), ranked_opens_at (Fri 00:00), ranked_closes_at (Sun 23:59:59), status (`scheduled`, `open`, `closed`, `ranked`) |
| `ranked_runs` | id, user_id, week_id, entry, seed, status (`started`, `finished`, `validated`, `rejected`, `voided`), inputs (text, appended), last_tick, claimed_score, claimed_ticks, claimed_hash, score, ticks, clean, caught, splits (jsonb), started_at, finished_at, validated_at. **Unique (user_id, week_id)** |
| `practice_bests` | user_id, week_id, score, ticks, inputs, updated_at. Primary key (user_id, week_id) |
| `friendships` | user_id, friend_id, created_at. Stored both directions |
| `items` | id (slug), kind (`mask`, `outfit`, `vehicle`, `pack`), name, price_cents (null if Loot-only), loot_cost (null if paid-only), active |
| `pack_items` | pack_id, item_id |
| `inventory` | user_id, item_id, source (`loot`, `stripe`, `crazygames`, `grant`), acquired_at. Primary key (user_id, item_id) |
| `equipped` | user_id, slot (`mask`), item_id |
| `purchases` | id, user_id, provider, provider_ref (unique), item_id, amount_cents, currency, status, created_at |
| `reward_claims` | user_id, day (date), count |

Indexes: `ranked_runs (week_id, status, score desc, ticks asc)` for boards; `practice_bests (week_id, score desc)`.

## Jobs

- **Rotation (`jobs/rotate.ts`)**, run every minute by an in-process scheduler, idempotent:
    - At `starts_at`: set week `open`; floors unlock by `unlockDay`.
    - At `ranked_closes_at`: set `closed`; void runs still `started` after 30 minutes with no chunks (refund the shot only if the server failed); validate everything `finished`.
    - When every run is validated or rejected: compute final ranks, set `ranked`, publish results.
    - Keep 4 future weeks scheduled; alert by email if fewer than 2 remain.
- **Validation (`jobs/validate.ts`)**: for each `finished` run, call `replay()` from `packages/sim` with the stored building version, seed, entry and inputs. If the score, ticks and hash match the claim, set `validated` and copy the results; otherwise `rejected`, with a log line for manual review. Run continuously in the background; expect ~0.1–0.5 s of CPU per run.

## Anti-cheat and integrity

1. One shot per account per week, enforced by the database unique key.
2. Shot spent at start; inputs only come from the stored log, so quitting and reloading resumes rather than retries.
3. Every ranked run is re-simulated; boards show only validated scores (provisional ranks are labelled).
4. Sign-in required for the shot; at most 3 new accounts per IP per day; email links only to real inboxes.
5. Guest practice scores never reach ranked boards.
6. If the server itself fails mid-run (5xx on chunks for over 60 s), the run is voided and the shot restored.

## Environment variables

`DATABASE_URL`, `JWT_SECRET`, `RESEND_API_KEY`, `MAIL_FROM`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `CRAZYGAMES_PUBLIC_KEY_URL`, `CLIENT_ORIGINS` (comma-separated for CORS: your site, CrazyGames domains), `SENTRY_DSN`, `POSTHOG_KEY`.

Added in T14 (validated in `apps/server/src/env.ts`; see `apps/server/.env.example`):

- `CRAZYGAMES_GAME_ID`: the game id from the CrazyGames Developer Portal. CrazyGames' docs require checking the token's `gameId`, otherwise a token issued for another game could sign in here. Required in production.
- `APP_URL`: the client URL that magic links point to (`APP_URL/?magic=<token>`).
- `PORT`, `HOST`: where the server listens (defaults 8787, 127.0.0.1).
- `TRUST_PROXY`: `true` behind a reverse proxy so per-IP rate limits see the client's address.
- `NODE_ENV=production` also requires `RESEND_API_KEY`, `MAIL_FROM` and `CLIENT_ORIGINS`; otherwise magic links go to the console mailer.
- `CLIENT_ORIGINS` entries may use a subdomain wildcard, e.g. `https://*.crazygames.com`.

T14 implementation notes: the `weeks` table also stores `building_version` (validation replays the exact version), and `magic_links.email` is always set (`user_id` only when the account already exists). The "3 new accounts per IP per day" limit applies to email and CrazyGames accounts and is kept in memory; guests have a per-IP rate limit (10 per hour) instead.

T15 implementation notes (weeks, buildings, rotation):

- Week maths lives in `packages/shared/src/week.ts` (also importable as `@one-job/shared/week`, which pulls in no zod). Weeks start Monday 00:00 UTC; floors open on `unlockDay`; getaway routes (exits) open Thursday (`GETAWAY_DAY`, equal to the sim's `EXITS_UNLOCK_DAY`); the ranked window is `ranked_opens_at` ≤ t < `ranked_closes_at` (Fri 00:00 to Sun 23:59:59).
- Week numbers run 1, 2, 3 … in start order. The schedule always holds this week and the next three (`SCHEDULE_WEEKS = 4`, counting the current week). New weeks start the Monday after the last one, or this Monday if the schedule has lapsed, so weeks are never created in the past.
- Each new week takes a building that has never been scheduled (lowest id first), using its latest version. When every building has already run, the one that ran longest ago repeats, so the game never goes dark. The alert fires when fewer than 2 upcoming weeks bring a building that has never run. It goes to `ALERT_EMAIL` at most once per UTC day per process; without `ALERT_EMAIL` it is logged as a warning.
- `pnpm db:seed` (`tools/seed-db.ts`) stores every `content/buildings/*.json` except `rookie` (the rookie job ships with the client), then tops up the schedule. `--from YYYY-MM-DD` sets the Monday of week 1 when nothing is scheduled yet. Re-running it is safe. Changed content under an existing id and version is refused, because weeks replay against the exact version: bump the version.
- `GET /week/current` returns `WeekCurrentResponse`. Unlocks and `rankedOpen` come from the server clock, so they flip exactly at midnight; `status` is the rotation job's view and can trail by up to a minute. `crews` counts non-voided ranked runs; `topTake` is the best validated score.
- `GET /building/:weekId` returns `BuildingResponse` `{ weekId, unlockedFloors, getawayOpen, building }` and 404 for weeks that have not started. The building keeps every floor slot, so it stays a valid sim `Building`. Floors at index ≥ `unlockedFloors` are sealed: all wall except the stairs landings, with nothing on them. A locked vault keeps only its floor number (door at 0,0, code 0-0-0). `exits` is empty until Thursday. Clients run it with `createRun(building, { unlockedFloors, ... })`. Dry-run re-simulation (T16) must use the same served building (`serveBuilding` in `apps/server/src/weeks/served-building.ts`).
- Rotation (`jobs/rotate.ts`) runs at start-up and then on every whole minute (`jobs/scheduler.ts`, no overlapping runs) inside a transaction holding a Postgres advisory lock. Statuses only move forward: scheduled → open → closed (at `ranked_closes_at`) → ranked (once no run for the week is `started` or `finished`). After an outage it jumps straight to the right state. Voiding stale `started` runs, validation and final ranks arrive with T16, ahead of the ranked step.
