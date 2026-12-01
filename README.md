# ONE JOB

A weekly browser heist. Practice the building all week with unlimited dry runs; you get **one ranked shot** per week. Your score is the money you get out with, multiplied by how fast you got out (up to ×2). Desktop browser only.

Read [CLAUDE.md](CLAUDE.md) and [docs/brief.md](docs/brief.md) first.

## Docs

| File | What it holds |
| --- | --- |
| [CLAUDE.md](CLAUDE.md) | Rules for AI coding assistants working in this repo |
| [docs/brief.md](docs/brief.md) | Product brief |
| [docs/spec-sim.md](docs/spec-sim.md) | Deterministic game simulation (`packages/sim`) |
| [docs/spec-client.md](docs/spec-client.md) | Browser client (`apps/client`) |
| [docs/spec-server.md](docs/spec-server.md) | API, database, jobs, anti-cheat (`apps/server`) |
| [docs/spec-money.md](docs/spec-money.md) | Ads + cosmetics: decision and implementation |
| [docs/spec-analytics.md](docs/spec-analytics.md) | Events and go/no-go dashboard |
| [docs/deploy.md](docs/deploy.md) | Hosting (Cloudflare + Railway) and the launch setup steps |
| [docs/build-plan.md](docs/build-plan.md) | The full MVP build plan: build order (tickets T01–T22) and the ticket prompts |
| [CREDITS.md](CREDITS.md) | Every third-party asset, its source and licence |

## Prerequisites

Node 22, pnpm, Git, Docker (local Postgres) and [Tiled](https://www.mapeditor.org/).

## Commands

Added by ticket T01 (stubs at first): `pnpm dev`, `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build:content`, `pnpm db:migrate`, `pnpm db:seed`. Later: `pnpm build:maps` (generated building maps, docs/tiled.md).

### Local server and database (T14)

1. `docker compose up -d --wait db` starts Postgres 18 on host port **5433** with two databases: `one_job` (dev) and `one_job_test` (wiped and re-migrated by every `pnpm test` run).
2. `cp apps/server/.env.example apps/server/.env`, then `pnpm db:migrate`.
3. `pnpm dev` runs the client (5173) and the server (8787). With `RESEND_API_KEY` empty, magic-link emails are printed to the server console.

After editing `apps/server/src/db/schema.ts`, run `pnpm --filter @one-job/server db:generate` to write the next SQL migration into `apps/server/drizzle/`. The server tests need the database running; they fail with a hint if it is not.
Added by T12: `pnpm build:assets` regenerates every model, texture, font, sound and brand image in `apps/client/public/assets` from `tools/assets` (deterministic; commit the output).

## MVP scope

The MVP proves the weekly one-shot loop and starts earning; everything that only works with thousands of weekly players waits.

| Area | In the MVP | Out (post-MVP) |
| --- | --- | --- |
| Content | 1 building per week, 3 floors (ground, vault, roof/getaway), hand-built in Tiled; 4 buildings ready before launch | Procedural generator, route-checking bot |
| Week | Floors unlock Mon / Tue / Wed, getaway routes Thu; ranked window Fri 00:00 – Sun 23:59 UTC; results Monday | The Building Learns, Security Memo, named countermeasures |
| Run | Entry point choice (2 per building), 4 gadgets (decoy radio, EMP puck, smoke, glass cutter), guards and cameras, keycards and doors, vault lock rings or loud drill, 3 loot types with weight, police clock, 2 exits, caught = keep 25%, Clean bonus +20% | Grapple, dogs, lasers, pressure plates, crew runs |
| Modes | Rookie job (60-second tutorial run with an instant practice score), dry runs, one ranked shot | Daily side jobs |
| Social | Global board, friends board (friend codes), dry-run practice board, text share card | Leagues, crews, city boards, City Wars, Wanted Wall, replays gallery |
| Accounts | Guest play for dry runs; sign-in required for the shot (CrazyGames login on the portal, email magic link on your site) | Social logins, account merge |
| Integrity | Shot locked at start, input log streamed every 2 s, crash resume, server re-simulation of every ranked run | Device fingerprinting, manual review tools |
| Money | Ads on CrazyGames (midgame after dry runs, 2 rewarded placements, menu banner); cosmetics shop with Loot soft currency and Stripe on your site | Planner subscription, season pass, sponsored buildings, CrazyGames purchases (once invited) |
| Presentation | PS2 look (480-line render, dithering, fog, vertex-style lighting), one music loop per screen, alarm stinger | Auto-clip video export, streamer mode |
| Platform | Desktop Chrome, Edge, Firefox, Safari; keyboard + mouse | Phones, tablets, gamepads, app stores, Steam |

### Definition of done

- [ ] A new visitor can play the rookie job and a dry run within 20 seconds of opening the link, with no sign-up.
- [ ] A signed-in player can take exactly one ranked shot per week; closing the tab mid-run resumes the same run on reload.
- [ ] Every ranked run is re-simulated on the server, and the server score matches the client score for 100% of honest runs.
- [ ] The building rotates and results publish automatically every Monday 00:00 UTC with no manual step.
- [ ] The CrazyGames build passes their QA with ads; the own-site build sells a mask through Stripe end to end.
- [ ] Initial download under 10 MB; 60 fps on a 2019 laptop with integrated graphics.
- [ ] Analytics events from [docs/spec-analytics.md](docs/spec-analytics.md) arrive in the dashboard.

## Architecture

The game rules live in one package that both the browser and the server import, so a ranked score is computed twice, independently, from the same inputs. Everything else is thin: the client draws and sends inputs, the server stores and checks.

```text
                    packages/sim  (pure, deterministic game rules)
                   /                                                   apps/client (browser)                               apps/server (Node)
      runs the sim at 30 Hz, renders getView(),   --->    stores the input log, replays it
      uploads packed inputs every 2 s                     with the same sim, validates,
                                                          ranks and publishes the boards
```

**A ranked shot, end to end:**

1. The player confirms the walk-in; the client calls `POST /runs/ranked/start` and the shot is spent.
2. The client runs the shared simulation locally at 30 ticks per second and uploads the packed inputs every 2 seconds.
3. On escape or capture, the client posts its claimed score, ticks and state hash.
4. The validation worker replays the stored inputs through the same simulation package; if everything matches, the score goes on the board.
5. Sunday 23:59 UTC the weekly job closes the window, ranks validated runs and publishes results for Monday.

## Repository structure

Every file the MVP needs, grouped so each AI prompt in section 13 touches one area. The `docs/` folder holds the specs the assistant reads before coding.

```text
one-job/
├─ CLAUDE.md                      # rules for the AI assistant (section 13)
├─ README.md
├─ package.json                   # pnpm workspaces, root scripts: dev, test, build, lint
├─ pnpm-workspace.yaml
├─ tsconfig.base.json             # strict: true, noUncheckedIndexedAccess: true
├─ .github/workflows/ci.yml       # install, typecheck, lint, test on every push
├─ docs/
│  ├─ brief.md                    # product brief (section 13)
│  ├─ spec-sim.md                 # section 7 of this doc
│  ├─ spec-client.md              # section 8
│  ├─ spec-server.md              # section 9
│  ├─ spec-money.md               # sections 2 and 10
│  └─ spec-analytics.md           # section 11
├─ packages/
│  ├─ sim/                        # deterministic game rules, zero dependencies
│  │  ├─ src/
│  │  │  ├─ index.ts              # public API: createRun, step, getView, encodeInputs, decodeInputs, replay
│  │  │  ├─ constants.ts          # TICK_HZ=30, SUB=1000, speeds, radii, timers, loot values
│  │  │  ├─ fixed.ts              # integer helpers: isqrt, clamp, sign, dot, angle tables
│  │  │  ├─ rng.ts                # xorshift32 seeded PRNG
│  │  │  ├─ types.ts              # Building, RunState, Input, Guard, Camera, Door, Loot, Events
│  │  │  ├─ building.ts           # load + validate building JSON, tile lookups, floor unlocks
│  │  │  ├─ movement.ts           # player movement, collision with walls and closed doors
│  │  │  ├─ los.ts                # grid line of sight (Bresenham), smoke blocking
│  │  │  ├─ noise.ts              # noise events and propagation radius
│  │  │  ├─ guards.ts             # patrol, suspicion, investigate, alert, chase state machine
│  │  │  ├─ cameras.ts            # sweeping cameras, EMP disable
│  │  │  ├─ interact.ts           # doors, keycards, glass, vault, loot pickup, exits
│  │  │  ├─ gadgets.ts            # decoy radio, EMP puck, smoke, glass cutter
│  │  │  ├─ vault.ts              # lock rings minigame and drill
│  │  │  ├─ heat.ts               # heat accumulation, alarm state, clean flag
│  │  │  ├─ police.ts             # police clock, unit spawns, pursuit, catch
│  │  │  ├─ scoring.ts            # take, rounding, clean bonus, caught 25%, splits per phase
│  │  │  ├─ step.ts               # one fixed tick: order of systems
│  │  │  └─ inputs.ts             # per-tick input packing and run-length encoding
│  │  └─ test/                     # one test file per module + determinism.test.ts + fixtures/
│  └─ shared/                     # API types and zod schemas, cosmetics catalog, week maths
│     └─ src/{api.ts, schemas.ts, catalog.ts, week.ts, events.ts}
├─ apps/
│  ├─ client/
│  │  ├─ index.html                # loading screen, canvas, UI root, SDK script tag (portal build only)
│  │  ├─ vite.config.ts            # two modes: "site" and "crazygames"
│  │  ├─ public/assets/            # models (.glb), textures, audio, fonts
│  │  └─ src/
│  │     ├─ main.ts                # boot: platform init, load assets, start state machine
│  │     ├─ app/state.ts           # screen state machine
│  │     ├─ app/api.ts             # typed fetch client for the server
│  │     ├─ app/session.ts         # guest/sign-in token storage
│  │     ├─ game/loop.ts           # fixed 30 Hz sim ticks + interpolated 60 fps render
│  │     ├─ game/input.ts          # keyboard/mouse → sim Input per tick
│  │     ├─ game/runner.ts         # dry run vs ranked run, chunk upload, resume
│  │     ├─ render/scene.ts        # Three.js renderer, iso camera, lights, fog
│  │     ├─ render/level.ts        # instanced walls/floors from building tiles
│  │     ├─ render/actors.ts       # player, guards, police, masks, animations
│  │     ├─ render/fx.ts           # vision cones, noise rings, smoke, alarm red wash
│  │     ├─ render/ps2.ts          # low-res target, dither + quantize pass, bloom
│  │     ├─ ui/screens/*.ts        # title, week, rookie, walkin, hud, results, debrief, shop, profile, signin
│  │     ├─ ui/share.ts            # share card text + copy
│  │     ├─ ui/styles.css
│  │     ├─ audio/audio.ts         # music per screen, SFX, mute on ads
│  │     ├─ platform/index.ts      # Platform interface (section 10)
│  │     ├─ platform/site.ts       # own-site: magic link, Stripe redirect, no ads
│  │     ├─ platform/crazygames.ts # SDK init, ads, banner, user token, gameplayStart/Stop
│  │     └─ analytics.ts           # PostHog wrapper, typed events from shared/events.ts
│  └─ server/
│     ├─ drizzle/                  # SQL migrations
│     └─ src/
│        ├─ index.ts               # Fastify app, plugins, routes, CORS, rate limits
│        ├─ env.ts                 # validated environment variables
│        ├─ db/schema.ts           # Drizzle tables (section 9)
│        ├─ auth/{guest,magic,crazygames,jwt}.ts
│        ├─ routes/{week,building,runs,boards,friends,shop,rewards,me,webhooks}.ts
│        ├─ jobs/rotate.ts         # Monday open / Sunday close and rank
│        ├─ jobs/validate.ts       # re-simulate ranked runs with packages/sim
│        └─ test/                  # route tests against a test database
├─ content/
│  ├─ tiled/                      # building-001.tmj ... building-004.tmj, tileset.tsj
│  └─ buildings/                  # generated building-00N.json (committed)
└─ tools/
   ├─ tiled-to-building.ts         # converter + validator
   ├─ replay-check.ts              # re-simulate a saved input log from the CLI
   └─ seed-db.ts                   # create weeks, catalog items, test users
```
