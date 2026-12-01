# Analytics

> Source: ONE JOB — MVP build plan, section 11 (2026-11-28). Keep this file in sync with the plan.

Track every step from link click to purchase, tagged by build (`site` or `crazygames`), so you can read the go/no-go gates from the assessment without guessing. Event names and properties live in `packages/shared/src/events.ts` as a typed union; the client cannot send an event that isn't defined there.

| Event | Key properties | Answers |
| --- | --- | --- |
| `app_loaded` | build, load_ms, referrer, week | Load speed, traffic sources |
| `rookie_start` / `rookie_end` | duration_ticks, completed | Does the first session land? |
| `dry_start` / `dry_end` | floor_unlocks, entry, score, ticks, caught, clean, reason | Dry runs per player, difficulty |
| `signin_prompt` / `signin_done` | method, trigger (`shot`, `purchase`) | Account conversion |
| `shot_start` / `shot_resume` / `shot_end` | score, ticks, clean, caught, dry_runs_before | Shot rate; crash resumes |
| `results_view` / `debrief_view` | rank, phase_lost | Debrief reach |
| `share_click` | source (`results`, `profile`), score | Share rate, the main growth lever |
| `friend_add` | via (`code`, `link`) | Social spread |
| `ad_request` / `ad_start` / `ad_finish` / `ad_error` | type, placement, error | Fill rate, impressions per daily player |
| `reward_granted` | placement | Rewarded engagement |
| `shop_open` / `item_view` | source, item_id | Shop funnel |
| `checkout_start` / `purchase_complete` (server-side) | item_id, amount_cents, provider | Payer conversion, ARPPU |
| `loot_spend` | item_id, cost | Earn/spend balance |
| `equip` | item_id | Cosmetic attachment |

**Dashboard (PostHog), checked weekly.**

| Metric | Gate target | Kill / rethink below |
| --- | --- | --- |
| D1 return | ≥ 25% | 15% |
| Week-2 / week-4 return | ≥ 30% / ≥ 15% | 15% / 8% |
| Shot rate (weekly players who take the shot) | ≥ 60% | 40% |
| Median dry runs before the shot | ≥ 3 | 1 |
| Share rate (players who share in a week) | ≥ 5% | 2% |
| Ad impressions per daily player (portal) | 2–3 | < 1 |
| Payer conversion by day 30 (signed-in players) | ≥ 1% | 0.3% |
| Server/client score mismatches | 0 | Any |

Also log server-side: validation results, rotation job runs, webhook outcomes, and chunk upload failures (with Sentry alerts).

**Implementation.** `packages/shared/src/events.ts` (typed events), `packages/shared/src/telemetry.ts` (PostHog batches and Sentry envelopes without SDKs), `apps/client/src/analytics/` (consent-gated sending, screen-change events in `screen-events.ts`, error reports, a dev-only overlay listing events as they fire) and `apps/server/src/telemetry.ts`. Nothing is sent before the player agrees to anonymous stats (one prompt, then Profile → Settings); error reports carry no player id. Keys: `VITE_POSTHOG_KEY`, `VITE_SENTRY_DSN` (site build variables) and `POSTHOG_KEY`, `SENTRY_DSN` (server); see [deploy.md](deploy.md).
