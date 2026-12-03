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
| `GET /building/:weekId` | any | Building JSON containing only floors unlocked so far (every floor, from Monday) |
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
| `POST /webhooks/stripe` | Stripe signature | On `checkout.session.completed`: record the purchase and grant items (idempotent by session id). On a full `charge.refunded`: mark it refunded and take the items back |
| `POST /rewards/claim` | any | Body: placement (`loot`). Grants +100 Loot; max 3 per user per UTC day |
| `GET /me` / `POST /me/equip` | any | Profile, Loot balance, inventory, equipped mask; equip an owned item |
| `POST /me/name` | signed-in | Choose the name shown on the boards |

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
    - At `starts_at`: set week `open`; floors unlock by `unlockDay` (all 0: the whole building opens at once).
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

Added for launch: `STRIPE_AUTOMATIC_TAX` (Stripe Tax at checkout, tax inside the price), `POSTHOG_HOST` (EU projects), `RAILWAY_GIT_COMMIT_SHA` (release tag in error reports; Railway sets it), and for deploys only `FIRST_WEEK` (read by `apps/server/release.sh`). Production requires `RESEND_API_KEY`, `MAIL_FROM` and `CLIENT_ORIGINS`. Errors (5xx, failed jobs, crashes) go to Sentry and business events (`purchase_complete`, `shot_validated`, `shot_rejected`, no player id) to PostHog via `src/telemetry.ts`. Hosting and setup: [deploy.md](deploy.md).

Added in T14 (validated in `apps/server/src/env.ts`; see `apps/server/.env.example`):

- `CRAZYGAMES_GAME_ID`: the game id from the CrazyGames Developer Portal. CrazyGames' docs require checking the token's `gameId`, otherwise a token issued for another game could sign in here. Optional: until it is set, `POST /auth/crazygames` answers 503, so the site can launch before the portal.
- `APP_URL`: the client URL that magic links point to (`APP_URL/?magic=<token>`).
- `PORT`, `HOST`: where the server listens (defaults 8787, 127.0.0.1).
- `TRUST_PROXY`: `true` behind a reverse proxy so per-IP rate limits see the client's address.
- `NODE_ENV=production` also requires `RESEND_API_KEY`, `MAIL_FROM` and `CLIENT_ORIGINS`; otherwise magic links go to the console mailer.
- `CLIENT_ORIGINS` entries may use a subdomain wildcard, e.g. `https://*.crazygames.com`.

T14 implementation notes: the `weeks` table also stores `building_version` (validation replays the exact version), and `magic_links.email` is always set (`user_id` only when the account already exists). The "3 new accounts per IP per day" limit applies to email and CrazyGames accounts and is kept in memory; guests have a per-IP rate limit (10 per hour) instead.

T15 implementation notes (weeks, buildings, rotation):

- Week maths lives in `packages/shared/src/week.ts` (also importable as `@one-job/shared/week`, which pulls in no zod). Weeks start Monday 00:00 UTC; floors open on `unlockDay` (0 for every floor of every building, which the content validator enforces); getaway routes (exits) open Monday (`GETAWAY_DAY` = 0, equal to the sim's `EXITS_UNLOCK_DAY`); the ranked window is `ranked_opens_at` ≤ t < `ranked_closes_at` (Fri 00:00 to Sun 23:59:59).
- Week numbers run 1, 2, 3 … in start order. The schedule always holds this week and the next three (`SCHEDULE_WEEKS = 4`, counting the current week). New weeks start the Monday after the last one, or this Monday if the schedule has lapsed, so weeks are never created in the past.
- Each new week takes a building that has never been scheduled (lowest id first), using its latest version. When every building has already run, the one that ran longest ago repeats, so the game never goes dark. The alert fires when fewer than 2 upcoming weeks bring a building that has never run. It goes to `ALERT_EMAIL` at most once per UTC day per process; without `ALERT_EMAIL` it is logged as a warning.
- `pnpm db:seed` (`tools/seed-db.ts`) stores every `content/buildings/*.json` except `rookie` (the rookie job ships with the client), then tops up the schedule. `--from YYYY-MM-DD` sets the Monday of week 1 when nothing is scheduled yet. Re-running it is safe. Changed content under an existing id and version is refused, because weeks replay against the exact version: bump the version.
- `GET /week/current` returns `WeekCurrentResponse`. Unlocks and `rankedOpen` come from the server clock, so they flip exactly at midnight; `status` is the rotation job's view and can trail by up to a minute. `crews` counts non-voided ranked runs; `topTake` is the best validated score.
- `GET /building/:weekId` returns `BuildingResponse` `{ weekId, unlockedFloors, getawayOpen, building }` and 404 for weeks that have not started. The building keeps every floor slot, so it stays a valid sim `Building`. Floors at index ≥ `unlockedFloors` are sealed: all wall except the stairs landings, with nothing on them. A locked vault keeps only its floor number (door at 0,0, code 0-0-0). `exits` is empty until `GETAWAY_DAY` (Monday, so never in practice). Clients run it with `createRun(building, { unlockedFloors, ... })`. Dry-run re-simulation (T16) must use the same served building (`serveBuilding` in `apps/server/src/weeks/served-building.ts`).
- Rotation (`jobs/rotate.ts`) runs at start-up and then on every whole minute (`jobs/scheduler.ts`, no overlapping runs) inside a transaction holding a Postgres advisory lock. Statuses only move forward: scheduled → open → closed (at `ranked_closes_at`) → ranked (once no run for the week is `started` or `finished`). After an outage it jumps straight to the right state. Voiding stale `started` runs, validation and final ranks arrive with T16, ahead of the ranked step.

T16 implementation notes (ranked lifecycle and validation):

- Shapes live in `packages/shared/src/schemas-runs.ts`, re-exported by `schemas.ts`. New error codes: `forbidden` (403, guest on a signed-in route), `ranked_closed`, `shot_taken`, `out_of_order`, `run_not_active`, `inputs_incomplete`, `week_closed` (all 409) and `claim_mismatch` (422, dry run).
- `POST /runs/ranked/start` returns `RankedRunInfo` `{ runId, weekId, entry, seed, unlockedFloors, buildingId, buildingVersion }`. The seed is a uniform uint32 other than 0 from `node:crypto`. A ranked run always plays the stored building with every floor open and the getaway open (`rankedBuilding` in `runs/judge.ts`): that is what `GET /building/:weekId` serves from Friday on. A refused start (window closed, bad entry) does not spend the shot.
- `ranked_runs.inputs` holds every stored input as one `encodeInputs` string. Each chunk is decoded strictly, merged and re-encoded with a compare-and-swap on `last_tick`, so concurrent chunks cannot both land. `fromTick` must equal `last_tick`; a gap or an overlap gets 409 `out_of_order`, and the client re-syncs from `GET /runs/ranked/active`. `last_chunk_at` (migration 0001) records when the last chunk arrived.
- `POST /runs/ranked/:id/finish` refuses a claim whose ticks exceed the stored inputs (`inputs_incomplete`: upload them first). A repeat with the same claim, such as an offline retry, answers again. The provisional rank counts validated runs that strictly beat the claim.
- Validation (`jobs/validate.ts`) claims runs with `FOR UPDATE SKIP LOCKED`, so workers never double-validate. A run whose inputs stop before it ends is rejected even if the claim matches (score 0). Finishing kicks the validator; the rotation drains it every minute too. If a run's building cannot be loaded, the run stays `finished` and is retried.
- Rotation: after `ranked_closes_at`, shots still `started` with no chunk for 30 minutes (`STALE_RUN_MS`; measured from `started_at` when there are none) are voided and stay spent. Then finished runs are validated and the week is ranked once none is pending. Final ranks are not stored: once a week is `ranked` its validated runs never change, so the `RANK()` the boards compute is final (`GET /results` reports `final`).
- Boards: `scope=global|friends|practice` plus an optional `board=ranked|practice`. Defaults: global → ranked, friends → practice (the week screen's friends practice board; `board=ranked` gives friends' ranked shots), practice → everyone's practice bests. Equal score and ticks share a rank. `around` is the caller ± 5 and may overlap `top`.
- `POST /runs/dry` sends the `unlockedFloors` and `getawayOpen` the client was served. The server refuses values beyond what is open now and replays against `serveBuilding` with those values (mode `dry`, no hash). It re-simulates only when the run would take #1 on the practice board, as the spec says, so lower practice scores are taken on trust.
- `pnpm replay-check <runId…>` or `pnpm replay-check --rejected [--week N]` re-runs the check read-only and prints the claim next to the replay (`runs/review.ts`).
- Not done yet: restoring the shot when the server itself failed (anti-cheat 6 needs a record of chunk 5xx errors).

T17 implementation notes (friends, results for the share card):

- `POST /friends` (body `AddFriendRequest { code }`, trimmed and upper-cased, so a pasted "ab3-kq7" works) and `GET /friends` (`FriendsResponse`, by display name) are signed-in only; shapes are in `packages/shared/src/schemas-friends.ts`. A friendship is stored both ways at once, so both players see each other on the friends board straight away. Only signed-in accounts can be added: a guest is deleted when it signs in, so its code would stop working (404 `not_found`, same as an unknown code). Your own code is 400. Adding twice answers `added: false`. At most `MAX_FRIENDS = 200` per account (409 `too_many_friends`). `POST /friends` is limited to 20 per 15 minutes per IP so codes (31^6) cannot be guessed. Both users are row-locked in id order while adding, so two crews adding each other cannot deadlock.
- `GET /results/:weekId/me` also returns `claimedTicks`, `provisionalRank` (where the claim sits among validated runs, while it awaits validation), `crews` (shots taken, voided excluded) and `medians`: the week's median ticks per phase over validated runs that reached it (`runs/medians.ts`, SQL `percentile_cont`, rounded to a tick). The share card colours each phase against these. Phases are counted by `phaseTicks` in `packages/shared/src/phases.ts`; `medians.test.ts` checks the SQL agrees with it.

T19 implementation notes (shop, Loot, Stripe):

- The catalog lives in `packages/shared/src/catalog.ts` (prices in US cents, `CURRENCY = 'usd'`, Loot amounts in `LOOT`). The server copies it into `items` and `pack_items` at start-up (`shop/catalog-sync.ts`, also run by `pnpm db:seed` and before every server test); items dropped from the catalog stay but turn inactive. Mask ids are the masks.glb node names; the Founder Pack holds three masks made for it (Blueprint, Safecracker, Vault Dial), sold only with the pack. Everyone owns the default `balaclava` without an inventory row; an empty mask slot means it.
- Shapes are in `packages/shared/src/schemas-shop.ts`. New error codes: `not_enough_loot`, `already_owned`, `not_for_sale` (409), `not_owned` (403), `reward_limit` (409). `DryRunResponse` gained `lootEarned`.
- Migration 0002: `CHECK (loot >= 0)` on `users` and a `loot_days (user_id, day, dry_runs)` table counting the dry runs paid today. Spending is `UPDATE … SET loot = loot - cost WHERE loot >= cost` with the user row locked, so Loot cannot go negative even under racing requests. Daily caps (10 paid dry runs, 3 reward claims) are one conditional upsert each. A guest signing in adds both counters into the account, so signing in never resets a cap.
- Loot earned: +20 for each accepted `POST /runs/dry`, the first 10 per UTC day (a refused claim earns nothing). +300 in the same transaction that spends the shot (`POST /runs/ranked/start`; `insertRankedRun` now uses ON CONFLICT so it is safe inside a transaction). +200 when validation finds the shot clean and not caught (an escape without raising the alarm). +100 per `POST /rewards/claim` (3 per UTC day; the server cannot see the ad, so this is a cap, not a proof).
- `GET /shop/catalog` (any session) marks `onSale` per item: false for the free default, the pack-only masks, and the Founder Pack after week 8 or when no week is running. `POST /shop/buy-with-loot` and `POST /shop/checkout` are signed-in only and answer `already_owned` for something owned (a granted pack is kept in the inventory, so it is never sold twice). Buying with Loot answers the updated `MeResponse`.
- Stripe is called without the SDK (`shop/stripe.ts`, fetch + `node:crypto`). Checkout Sessions use inline `price_data` (no Stripe Products to keep in sync), `client_reference_id` and `metadata[user_id]` = the user, `metadata[item_id]`, success URL `APP_URL/?shop=success&item=<id>&session_id={CHECKOUT_SESSION_ID}` and cancel URL `APP_URL/?shop=cancel&item=<id>`. No `STRIPE_SECRET_KEY` = 503 `not_configured`.
- `POST /webhooks/stripe` reads the raw body (its own content-type parser in an encapsulated scope, global rate limit off) and checks `Stripe-Signature` (HMAC-SHA256 of `t.body`, any `v1`, 5-minute tolerance). Only `checkout.session.completed` and `checkout.session.async_payment_succeeded` with `payment_status = 'paid'` grant: one transaction inserts `purchases` (ON CONFLICT on `provider_ref` = session id, so redelivery grants nothing) and the inventory rows, and sets `is_founder` for the Founder Pack. An amount different from the catalog price is granted but logged. A session naming no known user or item answers 200 (so Stripe stops retrying) and logs an error for a manual look; a bad signature is 400. No `STRIPE_WEBHOOK_SECRET` = 503.
- Refunds: `charge.refunded` with `refunded = true` (the whole amount; partial refunds keep the items). The charge does not name the item, so the server looks up its Checkout Session (`GET /v1/checkout/sessions?payment_intent=…`); if Stripe cannot be reached it answers 5xx and Stripe retries. One transaction (`revokePurchase`) sets `purchases.status = 'refunded'`, deletes the `stripe` inventory rows, unequips them, and clears `is_founder` for the Founder Pack. Items another `paid` purchase covers stay, so refunding a double charge keeps the mask. A refund that arrives before its "paid" event leaves a `refunded` row that blocks the late grant. The Stripe webhook must be subscribed to `charge.refunded`. Disputes (chargebacks) are not handled automatically.
- `POST /me/name` (signed-in only; guests 403) takes `{ name }`. Rules in `packages/shared/src/names.ts`: 3–16 letters, digits, spaces, `_ - .`; no impersonation (admin, support, one job…), no copies of generated names (`Thief 1234`), a short blocklist. Chosen names are unique ignoring case (partial unique index `users_chosen_name_unique`, migration 0003, column `name_set_at`); a clash is 409 `name_taken`. One change per 24 h (429 `too_soon`); `GET /me` carries `nameChangeableAt`. A CrazyGames sign-in no longer overwrites a chosen name. New accounts get `Thief 1234`-style defaults. Boards list the top 100 (`TOP_N`) plus 5 either side of the caller.
- `POST /me/equip` (any session) takes `{ slot: 'mask', itemId }`; `null` or `balaclava` clears the slot. Unowned masks are 403 `not_owned`; packs and unknown ids are 400.
- Testing a real test-mode purchase locally: put test keys in `apps/server/.env`, run `stripe listen --forward-to http://127.0.0.1:8787/webhooks/stripe` (it prints the `whsec_…` to use), start `pnpm dev`, buy a mask in the shop with card 4242 4242 4242 4242.
- Not done yet: the Founder badge on the boards (`is_founder` is stored but board rows do not carry it), server-side purchase/Loot analytics events (T21), CrazyGames in-game purchases (`canBuyWithMoney = false` there).
