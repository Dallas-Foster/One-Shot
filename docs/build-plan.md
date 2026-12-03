# ONE JOB — MVP build plan

2026-11-28 · Dallas

## 1. Summary

The MVP is a desktop-browser ONE JOB: one hand-built building a week, unlimited dry runs, one ranked shot per player per week, global and friends boards, a share card and a small cosmetics shop. It is designed to be built by one person with an AI coding assistant in about 12 weeks. **It earns from both ads and cosmetics.** Ads earn from the 98% who never pay and are the entry ticket to portal traffic; cosmetics earn about 6× more per active player, from the few who do pay.

| Decision | Choice | Why |
| --- | --- | --- |
| Revenue model | **Ads + cosmetics.** Ads on the CrazyGames build; cosmetics on both builds. No paid power, no extra shots | Portals bring the players, but they only take ad-integrated games; cosmetics carry the margin (section 2) |
| Platform | Desktop browser only: your own site + CrazyGames | Desktop avoids the iOS Safari crash risk and touch controls; CrazyGames has the largest open-submission audience |
| Language and engine | TypeScript everywhere; Three.js for rendering (replacing Godot) | AI assistants write TypeScript far more reliably than GDScript 4. One simulation package runs in the browser and on the server, which removes the cross-platform determinism risk. The download is a few MB instead of tens |
| Level authoring | Tiled (free map editor) + a converter script | No level editor to build; AI tools know Tiled's JSON format |
| Backend | Node + Fastify + Postgres on one small host | Cheapest setup that can re-run every ranked shot on the server |
| Payments | Stripe Checkout on your own site; Xsolla via CrazyGames once invited | No card data in your code; CrazyGames in-game purchases run through its SDK |
| Age target | Designed for 13+: non-lethal, no chat, no location sharing | Required for CrazyGames. **Confirm with counsel**; your earlier 16+ reasoning would rule the portal out |
| Cut from MVP | Leagues, crews, city boards, The Building Learns, Wanted Wall, Tuning, Planner, season pass, mobile | Added after the gates in the assessment are met |

**What you do with this doc:** set up the repo (section 13), copy sections 7–10 into spec files, and run the 22 prompts in section 13 in order, testing and committing after each. Section 12 is the schedule; section 15 is how it turns into money.

## 2. Monetization decision: ads + cosmetics

**Both, with cosmetics as the margin and ads as the volume.** Run cosmetics alone and you give up the portal audience, because portals only take ad-integrated games. Run ads alone and you give up about 85% of what each active player is worth. At Base-case volumes, both together earn about $1,950–$2,580 a month against $1,412 for cosmetics alone, and reach about 3× as many players.

**Per-player value.**

| Stream | Formula | Value per 1,000 daily players per month | Label |
| --- | --- | --- | --- |
| Ads (CrazyGames build) | (2.5 midgame × $3 eCPM + 0.5 rewarded × $5 eCPM) ÷ 1,000 = $0.010 per daily player, × 60% developer share = $0.006 | **~$180** | eCPMs [ASSUMPTION], anchored on web rewarded at ~$4–15 in the US and ~$1–3 in tier-3 countries ([AppLixir](https://www.applixir.com/?p=4354), [Playgama](https://playgama.com/blog/2026/04/15/10-ways-to-monetize-html5-games-that-actually-work-in-2026/)); share from CrazyGames 2026 jam terms ([Cinevva](https://app.cinevva.com/guides/web-game-monetization)) |
| Cosmetics | 2% monthly payers × $9 × 89% after fees, at DAU/MAU 0.15 = $0.036 per daily player | **~$1,080** | Assessment, section 9 |

The ad number is capped by the format. CrazyGames allows at most one midgame ad every 3 minutes and never during play ([CrazyGames ad requirements](https://docs.crazygames.com/requirements/ads/)). With 3–5 minute dry runs and ~15 minutes of play a day, 2–3 midgames per daily player is the realistic ceiling.

**The three options at Base volumes.** Assumes 8,800 monthly players on your own site (assessment Base, Month 12) and 20,000 more on CrazyGames, about 3,000 daily [ASSUMPTION: modest for a portal with 35–60M monthly users].

| Option | Who you reach | Monthly net revenue | Trade-off |
| --- | --- | --- | --- |
| A. Cosmetics only (own site; portals refuse ad-free games) | ~8,800 | **$1,412** | Cleanest experience; smallest audience; the Base distribution problem stays |
| B. Ads only (CrazyGames) | ~20,000 | **$540** (3,000 × $0.006 × 30) | Earns from everyone but very little per player; ignores your best customers |
| C. **Both** (cosmetics on both builds, ads on CrazyGames) | ~28,800 | **$1,952 now; ~$2,580** once CrazyGames enables in-game purchases (20,000 × 0.5% × $9 × 70%) | More code (two builds, one backend); ads cost a little retention |

Option C also compounds: 3× the players means 3× the share cards and friend invites, and the boards look alive sooner.

**Rules that keep it fair (built into the code, not left to judgement).**

1. No ad ever interrupts a run, and no ad appears on the walk-in, ranked run or ranked results screens. The shot is sacred.
2. Midgame ads only after a **dry-run** results screen, through the SDK, which enforces the 3-minute cap.
3. Rewarded ads only for things that never touch the ranked score: **Scout Cam** (shows camera cones for one dry run) and **+100 Loot** soft currency (3 a day, server-capped).
4. Rewarded and midgame ads are never offered in the same scene, a CrazyGames rule ([ads guidelines](https://crazygames-prod.firebaseapp.com/general/ads-guidelines)).
5. Your own site has **no ads** at launch. Google's H5 Games Ads is in closed beta and needs approval ([Google](https://developers.google.cn/ad-placement/docs/beta?hl=th)); apply, and add it only if accepted.
6. Cosmetics are cosmetic: masks, outfits, getaway vehicles. No Tuning, no extra shots, no boxes with random contents.

**Shop at launch.** 12 masks: 4 earned with Loot, 8 at $2.99–$4.99, plus a $9.99 Founder Pack (3 exclusive masks and a Founder badge on the boards). Nothing under $2.99: Stripe's fixed C$0.30 fee would take over 10% of a cheaper item ([Stripe Canada](https://www.stripe.com/en-ca/pricing)). The Planner subscription and season pass come after launch, once there are features worth paying for.

## 3. MVP scope

The MVP proves the weekly one-shot loop and starts earning; everything that only works with thousands of weekly players waits.

| Area | In the MVP | Out (post-MVP) |
| --- | --- | --- |
| Content | 1 building per week, 3 floors (ground, vault, roof/getaway), hand-built in Tiled; 4 buildings ready before launch | Procedural generator, route-checking bot |
| Week | Floors unlock Mon / Tue / Wed, getaway routes Thu; ranked window Fri 00:00 – Sun 23:59 UTC; results Monday | The Building Learns, Security Memo, named countermeasures |
| Run | Entry point choice (2 per building), 4 gadgets (decoy radio, EMP puck, smoke, glass cutter), guards and cameras, keycards and doors, vault dial or loud drill, 3 loot types with weight, police clock, 2 exits, caught = keep 25%, Clean bonus +20% | Grapple, dogs, lasers, pressure plates, crew runs |
| Modes | Rookie job (60-second tutorial run with an instant practice score), dry runs, one ranked shot | Daily side jobs |
| Social | Global board, friends board (friend codes), dry-run practice board, text share card | Leagues, crews, city boards, City Wars, Wanted Wall, replays gallery |
| Accounts | Guest play for dry runs; sign-in required for the shot (CrazyGames login on the portal, email magic link on your site) | Social logins, account merge |
| Integrity | Shot locked at start, input log streamed every 2 s, crash resume, server re-simulation of every ranked run | Device fingerprinting, manual review tools |
| Money | Ads on CrazyGames (midgame after dry runs, 2 rewarded placements, menu banner); cosmetics shop with Loot soft currency and Stripe on your site | Planner subscription, season pass, sponsored buildings, CrazyGames purchases (once invited) |
| Presentation | PS2 look (480-line render, dithering, fog, vertex-style lighting), one music loop per screen, alarm stinger | Auto-clip video export, streamer mode |
| Platform | Desktop Chrome, Edge, Firefox, Safari; keyboard + mouse | Phones, tablets, gamepads, app stores, Steam |

**Definition of done.**

- [ ] A new visitor can play the rookie job and a dry run within 20 seconds of opening the link, with no sign-up.
- [ ] A signed-in player can take exactly one ranked shot per week; closing the tab mid-run resumes the same run on reload.
- [ ] Every ranked run is re-simulated on the server, and the server score matches the client score for 100% of honest runs.
- [ ] The building rotates and results publish automatically every Monday 00:00 UTC with no manual step.
- [ ] The CrazyGames build passes their QA with ads; the own-site build sells a mask through Stripe end to end.
- [ ] Initial download under 10 MB; 60 fps on a 2019 laptop with integrated graphics.
- [ ] Analytics events from section 11 arrive in the dashboard.

## 4. Tech stack

One language (TypeScript), one repo, and the game rules in a single package with no dependencies. That is the setup an AI assistant handles best, and the only one where the browser and the server are guaranteed to compute the same score.

| Layer | Choice | Why this, not the alternative |
| --- | --- | --- |
| Language | TypeScript 5, strict mode, everywhere | AI tools are strongest in TypeScript; shared types between client and server catch mistakes at compile time |
| Repo | pnpm workspaces monorepo | One `pnpm test` covers everything; the sim package is imported by both apps |
| Game rules | `packages/sim`: pure TypeScript, integer maths only, no DOM, no dependencies | Runs identically in any browser and in Node. Replaces Godot, whose physics and maths functions may differ between a WebAssembly build and a server build |
| Rendering | Three.js with an orthographic isometric camera | Mature, widely known by AI tools, ~150 KB gzipped core; easy low-res render target for the PS2 look. Godot's web export is WebGL2-only and much larger to download |
| Client build | Vite | Fast dev server, small production bundles, simple config |
| UI screens | Plain HTML/CSS overlays driven by a tiny state machine (no React) | Fewer dependencies; menus are simple; keeps the bundle small |
| Levels | Tiled map editor (free) → `tools/tiled-to-building.ts` converter → building JSON | No editor to build; Tiled's format is well documented |
| Server | Node 22 + Fastify | Same language as the sim, so the validation worker just imports it |
| Database | Postgres 16 with Drizzle ORM and SQL migrations | One database for users, runs, boards and shop; Redis is unnecessary at MVP scale |
| Request schemas | Request schemas: zod, shared from `packages/shared` | One schema checks requests on both sides |
| Auth | Guest tokens; email magic links via Resend; CrazyGames user token (a signed JWT verified on the server) | CrazyGames exposes `getUserToken()` for back-end verification ([CrazyGames SDK](https://docs.crazygames.com/sdk/html5-v3/user)) |
| Payments | Stripe Checkout + webhook on your site; CrazyGames in-game purchases later | No card data in your code |
| Ads | CrazyGames HTML5 SDK v3 `ad` and `banner` modules | Required for monetization on CrazyGames; the SDK paces midgame ads itself ([CrazyGames ads](https://docs.crazygames.com/requirements/ads/)) |
| Analytics | PostHog (free tier) | Funnels and retention cohorts out of the box |
| Testing | Vitest (unit + determinism), Playwright (one smoke test of the run flow) | The sim is fully unit-testable without a browser |
| Hosting | Client: Cloudflare Pages (free). Server + Postgres: one small instance on Railway, Render or Fly.io (~$10–25/month) | Cheap, git-push deploys |
| Errors | Sentry free tier | You will not see crashes on players' machines otherwise |

**If you insist on Godot:** keep everything in this plan except sections 6 and 8. You would then need a fixed-point maths library in GDScript and a headless Godot server build for validation, and you should test cross-build determinism first.

## 5. Architecture

The game rules live in one package that both the browser and the server import, so a ranked score is computed twice, independently, from the same inputs. Everything else is thin: the client draws and sends inputs, the server stores and checks.

*(Architecture diagram: see the original plan doc.)*

**A ranked shot, end to end:**

1. The player confirms the walk-in; the client calls `POST /runs/ranked/start` and the shot is spent.
2. The client runs the shared simulation locally at 30 ticks per second and uploads the packed inputs every 2 seconds.
3. On escape or capture, the client posts its claimed score, ticks and state hash.
4. The validation worker replays the stored inputs through the same simulation package; if everything matches, the score goes on the board.
5. Sunday 23:59 UTC the weekly job closes the window, ranks validated runs and publishes results for Monday.

## 6. Repository structure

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
│  │  │  ├─ vault.ts              # dial minigame and drill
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

## 7. Game simulation spec (`packages/sim`)

The simulation is a pure function of (building, seed, entry point, inputs). The same inputs always give the same score, in any browser and on the server. Every number below is a starting value in `constants.ts`; tune it in playtests, but never introduce floating-point maths.

### Determinism rules (non-negotiable)

1. All state is integers. Positions are in sub-tile units: **1 tile = 1,000 units**. Money is stored in **thousands of dollars** (cash bag = 250).
2. Division uses `Math.trunc(a / b)`. Never `Math.sin`, `cos`, `sqrt`, `atan2`, `pow` or `random` at runtime. Use the committed integer tables in `fixed.ts` (cos/sin × 1000 for 0–359°) and an integer `isqrt`.
3. No `Date`, no `performance.now()`, no reading anything outside the arguments. Randomness only from `rng.ts` (xorshift32 seeded with the run seed).
4. Iterate guards, cameras and loot in array order. Pathfinding visits neighbours in a fixed order: N, E, S, W, NE, SE, SW, NW.
5. `hash(state)` returns a 32-bit FNV-1a hash of all state fields. Tests compare hashes every 100 ticks between a live run and its replay.

### Time and inputs

- Fixed tick: **30 ticks per second**. Hard cap 18,000 ticks (10 minutes); hitting it counts as caught.
- One `Input` per tick, packed into a 32-bit integer: move direction 0–8 (4 bits, 0 = none), sneak (1), run (1), interact held (1), gadget slot 0–4 (3 bits, 0 = none), target tile x (8) and y (8, only meaningful when a gadget fires).
- `encodeInputs` run-length encodes the integers as [value, count] varints, then base64. A 5-minute run is typically under 4 KB.

### Building format (output of the Tiled converter)

```ts
type Building = {
  id: string; name: string; version: number;
  floors: Floor[];                 // index 0 = ground
  unlockDay: number[];             // per floor: 0=Mon,1=Tue,2=Wed; getaway routes on 3=Thu
  entries: { name: string; floor: number; x: number; y: number }[];   // 2 per building
  guards: { id: string; floor: number; patrol: [number, number][]; facing: number }[];
  cameras: { floor: number; x: number; y: number; angleMin: number; angleMax: number; period: number }[];
  keycards: { color: 'red' | 'blue'; floor: number; x: number; y: number }[];
  loot: { type: 'cash' | 'bonds' | 'gold'; floor: number; x: number; y: number; inVault: boolean }[];
  vault: { floor: number; doorX: number; doorY: number; code: [number, number, number] };
  exits: { type: 'van' | 'heli' | 'boat'; floor: number; x: number; y: number }[];
  policeSpawns: { floor: number; x: number; y: number }[];
};
type Floor = { width: number; height: number; tiles: number[] };   // row-major
// tile codes: 0 floor, 1 wall, 2 glass, 3 door, 4 red-locked door, 5 blue-locked door,
//             6 stairs up, 7 stairs down, 8 vault wall
```

Stairs connect the same (x, y) on adjacent floors. Locked floors (by day) are walls to the sim; the server only serves unlocked floors.

### Systems and constants

| System | Rules | Starting constants |
| --- | --- | --- |
| **Movement** | 8 directions; diagonal speed × 707 / 1000; circle-vs-tile collision, resolved X then Y; closed doors block | Walk 100 units/tick (3 tiles/s), sneak 50, run 167; player radius 300 |
| **Carry weight** | Speed × (100 − 4 × halfUnits) / 100, floor at 40% | Cash 2 half-units, bonds 1, gold 4; max 12 half-units |
| **Noise** | Events {x, y, radius}; every guard within radius (straight-line, walls ignored in MVP) receives a stimulus | Run 4 tiles every 10 ticks; walk 1.5 tiles every 20 ticks; sneak silent; door 1; glass cut 3; drill 10 every 15 ticks; decoy 6 every 30 ticks |
| **Line of sight** | Bresenham over tiles; walls, closed doors, vault walls and smoke block; glass does not | — |
| **Guard vision** | In range, inside the cone (integer dot product against the cos table), and in line of sight | Range 6 tiles; half-angle 45° |
| **Guard states** | PATROL → SUSPICIOUS → INVESTIGATE → ALERT → SEARCH → PATROL. Suspicion 0–100 rises while the player is seen: + max(2, 10 − distance in tiles) per tick (half while sneaking); falls 1 per tick unseen. Noise sends a guard to INVESTIGATE (BFS path to the source, look around 90 ticks). Suspicion 100 = ALERT: chase the player; lose sight for 60 ticks = SEARCH last seen position for 150 ticks | Patrol 60 units/tick; chase 140; catch radius 600 units |
| **Cameras** | Sweep linearly between angleMin and angleMax over `period` ticks; player visible 15 consecutive ticks = camera alarm: Heat +25 and the 2 nearest guards INVESTIGATE that spot | Range 7 tiles; half-angle 30° |
| **Heat** | 0–100. Camera alarm +25; guard ALERT +20 (once per guard); +2 per 30 ticks while any guard is ALERT; drill +30. Heat ≥ 75 before the vault opens starts the police clock early. `clean` = no ALERT and no camera alarm in the whole run | — |
| **Interact** | Hold interact next to the target: door 10 ticks; locked door needs its keycard; pick up keycard 10; loot 15; glass with cutter 60 | Reach 1 tile |
| **Gadgets** | Decoy radio: thrown to a tile in line of sight, noise for 150 ticks. EMP puck: cameras within 4 tiles off for 300 ticks. Smoke: 3×3 tiles block sight for 240 ticks. Glass cutter: lets you cut glass | Throw range 6 (decoy), 5 (EMP, smoke). Charges: decoy 2, EMP 1, smoke 2, cutter 2 |
| **Vault: dial** | Three numbers 0–99. The dial moves 1 number every 2 ticks, reversing direction after each correct number. Interact within ±2 of the target = next number; a miss = 30-tick lockout. Silent | Code from the building |
| **Vault: drill** | Alternative: 450 ticks, Heat +30 at start, drill noise throughout | — |
| **Police clock** | Starts when the vault opens (or at Heat ≥ 75). Length = 2,700 − 9 × Heat ticks (90 s at Heat 0, 60 s at 100). At zero, spawn 1 + Heat ÷ 25 units at the police spawns nearest the player; they chase with BFS | Police speed 130; catch radius 600 |
| **Escape** | Player centre on an exit tile = escape; banks everything carried | Exits unlock Thu for dry runs |
| **Caught** | ALERT guard or police within catch radius, or the tick cap = run ends; keep 25% of carried value | — |
| **Score** | Carried value; × 120 / 100 if escaped and `clean`; caught = × 25 / 100; stored in $1,000 units (rounding is automatic). Tie-break: fewer ticks | Cash 250, bonds 400, gold 600 (thousands) |
| **Splits** | Record the tick of: vault reached, vault open, last loot pickup, end. Plus money left in the vault, and the reason for any loss (caught, Clean bonus missed) | Used by the debrief |

**Tick order in** **`step.ts`:** apply input → movement → interactions and gadgets → vault → noise → cameras → guards → police → heat → catch/escape check → emit events → tick + 1.

### Public API

```ts
createRun(b: Building, o: { seed: number; entry: number; unlockedFloors: number; mode: 'rookie' | 'dry' | 'ranked' }): RunState
step(s: RunState, input: number): SimEvent[]      // mutates s; events drive sound and UI
getView(s: RunState): RunView                      // render snapshot: positions, facings, cones, smoke, heat, clock
hash(s: RunState): number
encodeInputs(inputs: number[]): string; decodeInputs(e: string): number[]
replay(b: Building, o: CreateOpts, encoded: string): { score: number; ticks: number; clean: boolean; caught: boolean; splits: Splits; finalHash: number }
```

### Tests that must exist

- Unit tests per system (movement into walls, vision cone edges, suspicion maths, dial timing, carry slowdown, police clock length).
- `determinism.test.ts`: 1,000 seeded random input sequences, live run vs `replay` hash equal every 100 ticks; also run under a second JS engine in CI if available.
- Golden fixtures: 3 recorded runs of building 1 with fixed expected score, ticks and final hash. Any change to the sim that alters them must bump `Building.version` or the sim version.

## 8. Client spec (`apps/client`)

The client draws what the simulation says and sends inputs; it never decides outcomes. A first-time visitor must be playing within 20 seconds.

### Game loop

- `loop.ts` runs the sim at a fixed 30 ticks per second with an accumulator, and renders every animation frame, interpolating positions between the previous and current `RunView` (alpha = accumulator ÷ tick length).
- If a frame takes longer than 250 ms, cap catch-up at 8 ticks so the browser never freezes.
- Dry runs pause when the tab is hidden or Esc is pressed. Ranked runs have no pause menu; the sim stops while the tab is hidden and resumes when visible (thinking time doesn't change the outcome; execution does).

### Controls (desktop)

| Action | Key |
| --- | --- |
| Move | WASD or arrow keys |
| Run / sneak | Hold Shift / toggle C |
| Interact (doors, loot, keycards, vault dial press) | Hold E (dial: tap E or Space) |
| Select gadget | 1–4 |
| Throw gadget | Left-click a tile (the cursor tile is highlighted; out of range shows red) |
| Pause (dry runs only) | Esc |

### Rendering and the PS2 look

| Element | Implementation |
| --- | --- |
| Renderer | `WebGLRenderer({ antialias: false })`, pixel ratio 1, rendering to an 854×480 target, upscaled with nearest filtering to fill the window (letterboxed to 16:9) |
| Camera | Orthographic, isometric (yaw 45°, pitch ~35°), follows the player with smoothing; scroll wheel zooms between 3 fixed levels |
| Level | One `InstancedMesh` per tile type per floor. Only the player's floor is drawn, plus the floor below at 30% opacity. Walls between the camera and the player drop to knee height (cutaway) |
| Characters | Low-poly GLB models (1,000–3,000 triangles) with idle, walk, run and sneak clips via `AnimationMixer`. The mask is a separate mesh attached to the head bone, swapped from the player's equipped cosmetic |
| Guards and cameras | Vision cones as flat fan meshes, additive and semi-transparent (yellow in PATROL, orange SUSPICIOUS, red ALERT); a "?" or "!" sprite over the head |
| Effects | Noise as expanding rings; smoke as billboard sprites; EMP as a blue pulse; when the vault opens, the scene lights lerp to alarm red with a 1 Hz strobe |
| PS2 pass (`ps2.ts`) | One full-screen shader on the low-res target: 4×4 Bayer dithering, colour quantised to 5-6-5 bits, a faint alternating-line shimmer, linear fog. Optional low-res bloom (UnrealBloomPass), on by default, toggle in settings |
| Lighting | Ambient + one directional light; `MeshLambertMaterial` with low-res textures and nearest filtering; sodium-orange and teal point lights per room baked into vertex colours by the converter where possible |

### Screens and flow

```text
Boot → Title → (first visit) Rookie job → Results (practice) → Week screen
Week screen → Dry run: choose entry → Run → Dry results → [midgame ad, portal] → Week screen
Week screen (Fri–Sun) → Sign-in gate → Walk-in → Ranked run → Ranked results → Share card → Debrief → Week screen (locked)
Title → Shop | Profile (masks, friend code, settings)
```

| Screen | Contents |
| --- | --- |
| Title | Logo, "Play", "Shop", "Profile"; this week's #1 take and how many crews have gone in |
| Week | Building name and art; floors with unlock countdowns; your practice best; friends practice board; global board (top 10 + you); "Dry run" always; "Take your shot" Fri–Sun only, or "Shot taken: $X, rank #Y" |
| Rookie job | 60-second scripted mini-building teaching move, sneak, a door, one guard, the dial, one bag, the exit. Ends with an instant practice score |
| Walk-in | Entry point, equipped mask, "ONE SHOT. Ready?" with a 3-second hold-to-confirm, live counter ("18,402 crews have gone in this week. #1: $6.02M") |
| HUD | Heat bar, police clock (appears when started), bags and carried value, gadget slots with charges, noise indicator, floor name |
| Results | Big dollar figure, escaped / caught, Clean badge, provisional rank, split times; buttons: share, debrief, back |
| Debrief | Per phase: your time vs the player above you vs #1; money left in the vault; the free tip first ("Practise the dial in dry runs"), then any relevant cosmetic, never a power item |
| Shop | Masks grid: price or Loot cost, owned/equipped state, preview on a rotating character; Founder Pack banner |
| Sign-in gate | Portal: CrazyGames login prompt. Site: email magic link. Explains why: "One shot per person. Sign in to lock yours in." |

### Share card

Text only, copied to the clipboard, pastes anywhere:

```text
ONE JOB #12 · $4.18M · Clean getaway
🟩🟩🟨🟥  #312 of 18,402
one-job.gg/12
```

One square per phase (infiltrate, crack, loot, getaway): green = faster than the week's median, yellow = within 20%, red = slower or where money was lost. The domain is a placeholder until you clear the name.

### Ranked run safety

- `runner.ts` calls `POST /runs/ranked/start` first; the shot is spent from that moment.
- Every 2 seconds it uploads the new input chunk with its starting tick. Failed uploads queue and retry with backoff; the run keeps going.
- On load, if the server reports a started-but-unfinished ranked run, the client fetches the stored inputs, replays them instantly with the sim, and continues from that tick.
- On finish, it posts the claimed score, ticks and final hash. If offline, it stores them in localStorage and retries on next load.

### Audio

Web Audio wrapper (`audio.ts`): one looping track per screen group (menu, infiltrate, getaway), SFX triggered by `SimEvent`s (footstep, door, alert sting, dial click, drill, alarm stinger, siren). All audio mutes when an ad starts and resumes after.

### Performance budget

Initial download ≤ 10 MB (JS ≤ 1 MB gzipped, models and textures lazy-loaded per building); title on screen within 2 s on broadband; 60 fps on integrated graphics at 854×480 internal resolution; under 400 draw calls.

## 9. Server spec (`apps/server`)

One small Node process serves the API, runs the Monday rotation and validates every ranked run. It is the only source of truth for shots, scores, inventory and purchases.

### API endpoints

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
| `POST /webhooks/stripe` | Stripe signature | On `checkout.session.completed`: record the purchase and grant items (idempotent by session id). On a full `charge.refunded`: mark it refunded and take the items back |
| `POST /rewards/claim` | any | Body: placement (`loot`). Grants +100 Loot; max 3 per user per UTC day |
| `GET /me` / `POST /me/equip` | any | Profile, Loot balance, inventory, equipped mask; equip an owned item |

### Database schema (Drizzle, Postgres)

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

### Jobs

- **Rotation (`jobs/rotate.ts`)**, run every minute by an in-process scheduler, idempotent:
    - At `starts_at`: set week `open`; floors unlock by `unlockDay`.
    - At `ranked_closes_at`: set `closed`; void runs still `started` after 30 minutes with no chunks (refund the shot only if the server failed); validate everything `finished`.
    - When every run is validated or rejected: compute final ranks, set `ranked`, publish results.
    - Keep 4 future weeks scheduled; alert by email if fewer than 2 remain.
- **Validation (`jobs/validate.ts`)**: for each `finished` run, call `replay()` from `packages/sim` with the stored building version, seed, entry and inputs. If the score, ticks and hash match the claim, set `validated` and copy the results; otherwise `rejected`, with a log line for manual review. Run continuously in the background; expect ~0.1–0.5 s of CPU per run.

### Anti-cheat and integrity

1. One shot per account per week, enforced by the database unique key.
2. Shot spent at start; inputs only come from the stored log, so quitting and reloading resumes rather than retries.
3. Every ranked run is re-simulated; boards show only validated scores (provisional ranks are labelled).
4. Sign-in required for the shot; at most 3 new accounts per IP per day; email links only to real inboxes.
5. Guest practice scores never reach ranked boards.
6. If the server itself fails mid-run (5xx on chunks for over 60 s), the run is voided and the shot restored.

### Environment variables

`DATABASE_URL`, `JWT_SECRET`, `RESEND_API_KEY`, `MAIL_FROM`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `CRAZYGAMES_PUBLIC_KEY_URL`, `CLIENT_ORIGINS` (comma-separated for CORS: your site, CrazyGames domains), `SENTRY_DSN`, `POSTHOG_KEY`.

## 10. Monetization implementation

All money code sits behind one `Platform` interface, so the game code never knows which build it is in. The CrazyGames build earns from ads (and later purchases through CrazyGames); the site build earns from Stripe.

### Platform interface (`apps/client/src/platform/index.ts`)

```ts
export interface Platform {
  name: 'site' | 'crazygames';
  init(): Promise<void>;
  loadingStart(): void; loadingStop(): void;
  gameplayStart(): void; gameplayStop(): void;     // call around every run
  showMidgameAd(): Promise<void>;                  // resolves after the ad, or at once if none/no fill
  showRewardedAd(): Promise<boolean>;              // true only if the ad completed
  showBanner(slotId: string): void; hideBanner(slotId: string): void;
  signIn(): Promise<string | null>;                // returns a server session token
  canBuyWithMoney: boolean;
  buy(itemId: string): Promise<'ok' | 'cancelled' | 'error'>;
  onAdStart(cb: () => void): void; onAdEnd(cb: () => void): void;   // mute audio, pause sim
}
```

- `site.ts`: ads are no-ops (`showRewardedAd` hides the rewarded buttons via a flag); `signIn` opens the magic-link screen; `buy` calls `POST /shop/checkout` and redirects to Stripe.
- `crazygames.ts`: loads `https://sdk.crazygames.com/crazygames-sdk-v3.js` and calls `SDK.init()`, wrapping the `ad`, `banner`, `game` and `user` modules ([CrazyGames SDK v3](https://docs.crazygames.com/sdk/html5-v3/intro)). Ads use `SDK.ad.requestAd('midgame' | 'rewarded', callbacks)` ([video ads](https://docs.crazygames.com/sdk/html5-v3/video-ads)). `signIn` uses the user module's auth prompt and `getUserToken()`, then posts the token to `/auth/crazygames`. `canBuyWithMoney = false` until CrazyGames enables in-game purchases for the game.

### Ad placements (CrazyGames build only)

| Placement | Type | Where | Rule |
| --- | --- | --- | --- |
| `after_dry_run` | Midgame | When the player leaves the dry-run results screen | SDK enforces max 1 per 3 minutes; never after rookie job or any ranked screen |
| `scout_cam` | Rewarded | Entry-select screen for a dry run: "Watch an ad: see camera cones this run" | Dry runs only; effect must apply (CrazyGames rejects rewarded buttons with no effect) |
| `loot_bonus` | Rewarded | Shop and week screen: "+100 Loot" | Max 3 per UTC day, enforced by `/rewards/claim` |
| `menu_banner` | Banner | Week screen and shop side panel | Hidden during runs, walk-in and ranked results |

Screens with a rewarded button never also trigger a midgame ad on entry or exit. Audio mutes and the sim stays paused for the whole ad.

### Loot (soft currency)

| Earn | Amount | Spend |
| --- | --- | --- |
| Each dry run finished (first 10 per day) | 20 | Earnable masks: 1,500–3,000 Loot (about 1–2 weeks of normal play) |
| Ranked shot taken | 300 | — |
| Rewarded ad (portal, 3/day) | 100 | — |
| Clean getaway on the shot | 200 bonus | — |

Loot cannot be bought with money in the MVP. That keeps consumer-law exposure low and avoids a premium currency to balance.

### Catalog at launch (`packages/shared/src/catalog.ts`)

| Item | Price | Notes |
| --- | --- | --- |
| Plain balaclava | Free (default) | Everyone starts with it |
| 4 earnable masks (e.g. Hockey, Paper Bag, Clown, Welder) | 1,500–3,000 Loot | Proves the shop to non-payers |
| 5 premium masks (e.g. Chrome Skull, Tiger, Astronaut, Disco, Ghost) | $2.99 each | Seen on boards, share card art, walk-in |
| 3 rare premium masks (e.g. Gold Bar, Neon Oni, Mirror) | $4.99 each | Animated material or glow |
| Founder Pack | $9.99 | 3 exclusive masks + permanent Founder badge on the boards; sold only for the first 8 weeks |

All designs are original; no real brands, characters or logos.

### Stripe flow (site build)

1. Client calls `platform.buy(itemId)` → `POST /shop/checkout`.
2. Server creates a Checkout Session (mode `payment`, the item's price, `client_reference_id` = user id, success and cancel URLs back to the shop) and returns its URL.
3. Client redirects; Stripe takes payment.
4. Stripe calls `POST /webhooks/stripe`; the server verifies the signature, then in one transaction inserts `purchases` (unique `provider_ref`) and `inventory` rows.
5. The success page polls `GET /me` until the item appears, then auto-equips it.
6. Enable Stripe Tax, or switch to a merchant of record before selling outside Canada at volume (assessment, section 8).

Purchases work only for signed-in users, so items are never lost with a cleared browser.

## 11. Analytics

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

## 12. Build order

22 tickets over about 12 weeks, simulation first. Nothing visual is built until the rules are proven deterministic, and nothing about money is built until a full run works end to end. Weeks assume ~25–35 focused hours a week with an AI assistant [ASSUMPTION]; double them part-time.

| # | Ticket | Week | Needs | Done when |
| --- | --- | --- | --- | --- |
| T01 | Repo scaffold: pnpm workspaces, strict TS, Vitest, ESLint, Prettier, CI, CLAUDE.md, docs/ specs | 1 | — | `pnpm test` and CI pass on an empty test in each package |
| T02 | Sim foundations: constants, fixed-point helpers with committed cos/sin tables, isqrt, xorshift32, core types | 1 | T01 | Unit tests for every helper; no `Math.` calls except `trunc`, `imul`, `abs`, `min`, `max` |
| T03 | Building loader + grid, movement, collision, doors as walls | 1–2 | T02 | Player can't pass walls; diagonal speed correct; tests for corners |
| T04 | Input packing, RLE encode/decode, `step`, `hash`, `replay`, determinism harness | 2 | T03 | 1,000 random runs: replay hash = live hash every 100 ticks |
| T05 | Line of sight, guard patrol and vision cone, suspicion | 2–3 | T04 | Tests: seen in cone, unseen behind wall and outside angle; suspicion rates |
| T06 | Noise, guard INVESTIGATE / ALERT / SEARCH with BFS, cameras, heat, clean flag | 3 | T05 | Scripted scenario tests for each state change |
| T07 | Interactions: doors, keycards, locked doors, glass, loot pickup with weight | 3–4 | T06 | Tests: keycard opens matching door only; carry slowdown values |
| T08 | Gadgets: decoy, EMP, smoke, glass cutter, charges, range checks | 4 | T07 | Tests per gadget, including smoke blocking sight |
| T09 | Vault dial and drill; police clock, spawns, pursuit; escape, caught, scoring, splits | 4 | T08 | Golden fixture run with expected score; police clock lengths at Heat 0/50/100 |
| T10 | Tiled pipeline: tileset, layer conventions, converter + validator, building 1 | 5 | T09 | `pnpm build:content` makes building-001.json; validator rejects missing exits or unreachable vault |
| T11 | Client boot: Vite, Three.js scene, iso camera, level instancing, fixed loop + interpolation, keyboard input, play building 1 with placeholder cubes | 5–6 | T10 | Full dry run playable in the browser with cubes, 60 fps |
| T12 | Actors and effects: GLB characters, animations, masks on head bone, vision cones, noise rings, smoke, alarm wash, HUD | 6 | T11 | Every sim state visible on screen; HUD values match `getView` |
| T13 | Screens and flow: state machine, title, week, rookie job, entry select, results, debrief stub, settings | 7 | T12 | New visitor reaches a dry run in under 20 s; rookie job completes |
| T14 | Server foundations: Fastify, env, Drizzle schema + migrations, guest auth, JWT, magic links, CrazyGames token verify | 7–8 | T01 | Route tests pass against a test database |
| T15 | Weeks and buildings: seed script, `/week/current`, `/building/:id` floor filtering, rotation job | 8 | T14 | Fake clock test: Mon/Tue/Wed/Thu unlocks and Fri window behave |
| T16 | Ranked lifecycle: start, chunks, active/resume, finish, validation worker, boards, results | 8–9 | T15, T09 | E2E: play a ranked run, kill the tab, resume, finish; validated score equals client score |
| T17 | Client ↔ server: api.ts, session, ranked runner with chunk upload and resume, boards on week screen, friends and friend codes, share card | 9 | T16, T13 | Two accounts see each other on the friends board; share text copies |
| T18 | Platform layer: interface, site.ts, crazygames.ts (init, loading/gameplay events, ads, banner, auth); placements and rules | 10 | T17 | CrazyGames QA tool shows ads at the 3 placements and none during runs |
| T19 | Shop: catalog, Loot earn/spend, inventory, equip, Stripe Checkout + webhook, rewarded Loot claim cap | 10 | T18 | Test-mode purchase grants the mask; 4th daily reward claim refused |
| T20 | PS2 look and audio: low-res target, dither/quantize shader, bloom toggle, fog, lights, music, SFX, ad muting | 11 | T12 | Side-by-side screenshot matches the art direction; 60 fps held |
| T21 | Analytics + errors: typed events, PostHog, Sentry, server event logging | 11 | T17 | Every event in section 11 appears in PostHog from a test session |
| T22 | Content and launch: buildings 2–4, playtest fixes, performance pass, deploy scripts, CrazyGames build and submission, site build | 12 | all | Definition of done in section 3 met |

**Order rule:** T14–T15 (server) can run in parallel with T11–T13 (client) if you alternate days, but T16 needs both the sim (T09) and server (T15).

## 13. How to build it with an LLM

Use an AI coding assistant that works inside your repo and can run commands (for example Claude Code), not a chat window you paste code into. Give it the specs as files, one ticket per session, and make it prove each step with tests before you move on. The prompts below are written to be pasted as-is.

### One-time setup (half a day)

1. Install Node 22, pnpm, Git, Docker (for a local Postgres), and Tiled.
2. Create an empty Git repo called `one-job` and open your AI coding assistant in it.
3. Export this doc to Markdown and split it into `docs/`: section 7 → `spec-sim.md`, 8 → `spec-client.md`, 9 → `spec-server.md`, 2 + 10 → `spec-money.md`, 11 → `spec-analytics.md`, 3 and 6 → the scope, definition of done and file tree in `README.md`.
4. Create `CLAUDE.md` and `docs/brief.md` with the text below (prompt T01 does this for you if you paste them in).
5. Create accounts you'll need later: Stripe (test mode), Resend, PostHog, Sentry, CrazyGames developer portal, Railway/Render/Fly.io, Cloudflare Pages.

### The loop for every ticket

1. Start a fresh session (clean context).
2. Paste the ticket's prompt. The assistant reads the specs it names, proposes a short plan, and lists the files it will touch.
3. Approve or correct the plan, then let it write code **and tests**, and run `pnpm test` and `pnpm typecheck` itself.
4. You run the game (`pnpm dev`) and check the ticket's "done when" from section 12 with your own eyes.
5. Commit with the ticket number (`T07: interactions`). If something breaks later, `git bisect` finds it.
6. If it gets stuck, paste the exact error output and the failing test name; don't describe it in your own words.

**Watch for these AI mistakes:** `Math.random`, `Math.sin` or floats creeping into `packages/sim`; changing a constant or a golden fixture to make a test pass; adding dependencies you didn't ask for; skipping tests "for now"; mocking the thing under test. CLAUDE.md forbids all of these, but check the diff.

### `CLAUDE.md` (repo root)

```markdown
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
pnpm dev (client + server), pnpm test, pnpm typecheck, pnpm lint, pnpm build:content, pnpm db:migrate, pnpm db:seed

## Done means
Tests pass, types pass, the ticket's acceptance check in docs works, and you list what you changed and anything left open.
```

### `docs/brief.md`

```markdown
# ONE JOB — product brief
Pitch: a weekly heist. Practise the building all week; you get one ranked shot. Your score is the money you get out with.
Week (UTC): Mon floor 1 opens, Tue floor 2, Wed vault floor, Thu getaway routes. Ranked window Fri 00:00 – Sun 23:59.
Monday: results published, new building.
Run (3–5 min): choose entry → sneak past guards and cameras (non-lethal) → crack the vault (silent dial or loud drill)
→ grab bags (each slows you) → police clock starts → escape to an exit. Caught = keep 25%. Clean (never spotted) = +20%.
MVP: 1 building/week, rookie job, dry runs, one shot, global + friends + practice boards, text share card,
cosmetic masks (Loot or money), ads on the CrazyGames build only.
Not in MVP: leagues, crews, city boards, adaptive buildings, Wanted Wall, Tuning, subscriptions, mobile.
Look: PS2 low-poly, 480-line render, dithering, fog, sodium-orange and teal light, alarm red after the vault opens.
Money: ads (CrazyGames midgame after dry runs; rewarded Scout Cam and +100 Loot) + cosmetics (Stripe on own site).
Never sold: extra shots, retries, score advantages, random boxes.
Audience: 13+ desktop players. Target: playable within 20 s of opening the link, no sign-up until the ranked shot.
```

### The 22 prompts

Paste one per session, in order. Each ends with the same instruction to plan first and test before finishing.

**T01 — Repo scaffold**

```text
Set up the ONE JOB monorepo exactly as in README.md's file tree: pnpm workspaces with packages/sim, packages/shared,
apps/client, apps/server, tools/, content/. tsconfig.base.json with strict and noUncheckedIndexedAccess.
Add Vitest to every package, ESLint + Prettier, root scripts (dev, test, typecheck, lint, build:content, db:migrate,
db:seed as stubs), and .github/workflows/ci.yml running install, typecheck, lint, test. Create CLAUDE.md and
docs/brief.md with the text I paste below. Add an ESLint rule that bans Math.random, Math.sin, Math.cos, Math.sqrt,
Math.atan2, Math.pow, Date and performance inside packages/sim. One placeholder test per package.
Plan first, then implement, then run pnpm test and pnpm typecheck.
[paste CLAUDE.md and brief.md here]
```

**T02 — Sim foundations**

```text
Read docs/spec-sim.md (Determinism rules, Time and inputs, Building format). In packages/sim implement constants.ts
(all starting constants from the Systems table), fixed.ts (COS and SIN tables ×1000 for 0–359 degrees as committed
integer literals generated by a one-off script in tools/, isqrt, clamp, sign, dot, dist2), rng.ts (xorshift32 with
seed, nextInt(max)), and types.ts (Building, Floor, RunState, RunView, SimEvent, Splits). Unit-test every helper,
including isqrt on 0, 1, perfect squares and large values, and rng sequence stability for a fixed seed.
Plan first, then implement, then run pnpm test and pnpm typecheck.
```

**T03 — Building, grid, movement**

```text
Read docs/spec-sim.md. Implement building.ts (validate a Building object, tile lookup by floor/x/y, treat floors
locked by unlockedFloors as walls) and movement.ts (8-direction movement, walk/sneak/run speeds, diagonal ×707/1000,
circle-vs-tile collision resolved X then Y, closed doors block, stairs move the player to the same x,y on the next
floor when they step on them). Create test/fixtures/tiny-building.json (a 12×8 two-floor test map). Tests: walls block,
sliding along walls, corners, diagonal speed, stairs, locked floors. Plan first, implement, run pnpm test and typecheck.
```

**T04 — Inputs, step, replay, determinism harness**

```text
Read docs/spec-sim.md (Time and inputs, Public API, Tests that must exist). Implement inputs.ts (pack/unpack the
32-bit Input; RLE varint encode to base64 and decode), createRun, step (calling only movement for now, in the tick
order from the spec), getView, hash (FNV-1a over every state field in a fixed order), and replay. Write
determinism.test.ts: 1,000 runs with seeded random input sequences of 300–3,000 ticks on tiny-building; assert replay
hash equals live hash every 100 ticks and at the end. Plan first, implement, run pnpm test and typecheck.
```

**T05 — Line of sight, guards, vision**

```text
Read docs/spec-sim.md (Line of sight, Guard vision, Guard states). Implement los.ts (Bresenham over tiles; walls,
closed doors, vault walls block; glass does not) and the PATROL and SUSPICIOUS parts of guards.ts: waypoint patrol at
patrol speed, facing toward movement, vision check using the COS table and integer dot products, suspicion rise and
decay exactly as specified. Add guards to step() in the right order and to hash(). Tests: player seen inside cone,
not seen behind wall, not seen at 46°, suspicion rates at 2 and 8 tiles and while sneaking.
Plan first, implement, run pnpm test and typecheck.
```

**T06 — Noise, alert states, cameras, heat**

```text
Read docs/spec-sim.md. Implement noise.ts (events with radius and emit intervals), guard INVESTIGATE (BFS path with
the fixed neighbour order, look around 90 ticks), ALERT (chase speed, catch radius sets a caught flag), SEARCH (60
ticks lost sight → search last seen 150 ticks → PATROL), cameras.ts (linear sweep, 15-tick spot → alarm, 2 nearest
guards investigate), and heat.ts (all increments, clean flag). Scenario tests: running near a guard triggers
INVESTIGATE; full suspicion triggers ALERT and Heat +20 once; camera alarm adds 25; clean stays true when unseen.
Plan first, implement, run pnpm test and typecheck.
```

**T07 — Interactions and loot**

```text
Read docs/spec-sim.md (Interact, Carry weight). Implement interact.ts: hold-to-interact timers for doors, keycard
pickup, locked doors needing the matching keycard, loot pickup with half-unit weights and max carry, exits (escape
flag). Apply carry slowdown in movement. Emit SimEvents for each completed interaction. Tests: red keycard opens red
door only; interact cancelled when moving away; carry slowdown at 0, 4 and 12 half-units; cannot exceed max carry.
Plan first, implement, run pnpm test and typecheck.
```

**T08 — Gadgets**

```text
Read docs/spec-sim.md (Gadgets). Implement gadgets.ts: decoy radio (thrown to a target tile within range and line of
sight, noise for 150 ticks), EMP puck (cameras within 4 tiles disabled 300 ticks), smoke (3×3 tiles block LOS 240
ticks), glass cutter (enables cutting glass, 60-tick interact, noise 3, tile becomes floor). Charges per run, range
checks, invalid targets do nothing and consume nothing. Tests for each, including smoke blocking a guard's view and
EMP stopping a camera alarm. Plan first, implement, run pnpm test and typecheck.
```

**T09 — Vault, police, scoring**

```text
Read docs/spec-sim.md (Vault dial, Vault drill, Police clock, Escape, Caught, Score, Splits). Implement vault.ts,
police.ts and scoring.ts and wire them into step(). Run ends on escape, caught or the 18,000-tick cap. replay()
returns score, ticks, clean, caught, splits, finalHash. Record three golden runs on tiny-building as fixtures with
their expected outputs. Tests: dial success and 30-tick lockout; drill adds Heat 30; police clock 2,700/2,250/1,800
ticks at Heat 0/50/100; caught keeps 25%; clean escape ×1.2; tie-break by ticks.
Plan first, implement, run pnpm test and typecheck.
```

**T10 — Tiled pipeline and building 1**

```text
Read docs/spec-sim.md (Building format). Define Tiled conventions in docs/tiled.md: one tile layer per floor named
floor-0, floor-1, floor-2 using tileset.tsj whose tile ids map to the sim tile codes; object layers per floor for
entries, guards (polyline patrol), cameras (properties angleMin, angleMax, period), keycards, loot (type, inVault),
vault (code), exits (type), police spawns; map properties name and unlockDay. Write tools/tiled-to-building.ts that
converts content/tiled/*.tmj to content/buildings/*.json and validates: 2 entries, a vault, ≥2 exits, every exit and
the vault reachable by BFS from an entry. Then create building-001.tmj (a 3-floor bank, about 40×30 tiles per floor,
4 guards, 3 cameras, 1 keycard door, 10 loot) and generate its JSON. Wire pnpm build:content.
Plan first, implement, run pnpm test and typecheck.
```

**T11 — Client boot with placeholder cubes**

```text
Read docs/spec-client.md (Game loop, Controls, Rendering). In apps/client set up Vite, render/scene.ts (Three.js,
orthographic isometric camera following the player, 854×480 render target upscaled with nearest filtering),
render/level.ts (InstancedMesh per tile type for the current floor, floor below at 30% opacity, wall cutaway near the
player), game/loop.ts (fixed 30 Hz with accumulator, interpolation, 8-tick catch-up cap), game/input.ts (keys to the
packed Input; mouse ray to the cursor tile). Load content/buildings/building-001.json and play a full dry run with
coloured cubes for player, guards, police. Show the FPS in dev. Plan first, implement, run pnpm test and typecheck.
```

**T12 — Actors, effects, HUD**

```text
Read docs/spec-client.md (Rendering table, HUD). Implement render/actors.ts (load GLB models from public/assets,
AnimationMixer idle/walk/run/sneak chosen from speed, mask mesh attached to the head bone by item id), render/fx.ts
(vision cone fans coloured by guard state, camera cones, "?"/"!" sprites, noise rings from SimEvents, smoke sprites,
EMP pulse, alarm red lerp and strobe after the vault opens), and the HUD overlay (heat, police clock, bags and value,
gadget slots and charges, floor name, cursor tile highlight with range colour). Use placeholder models if mine aren't
in assets yet. Plan first, implement, run pnpm test and typecheck.
```

**T13 — Screens and flow**

```text
Read docs/spec-client.md (Screens and flow). Implement app/state.ts as a small state machine and ui/screens for title,
week (with mocked week data for now), rookie job (author content/tiled/rookie.tmj: a tiny one-floor building with one
guard, one door, the dial and one bag), entry select, dry results, debrief stub, settings (volume, bloom toggle).
Plain HTML/CSS overlays in ui/styles.css with a chunky chrome-edged font. First visit goes straight to the rookie job.
Plan first, implement, run pnpm test and typecheck.
```

**T14 — Server foundations and auth**

```text
Read docs/spec-server.md (API endpoints: auth rows; Database schema; Environment variables). In apps/server set up
Fastify with env validation, CORS from CLIENT_ORIGINS, rate limiting, Drizzle schema for every table in the spec with
migrations, and a docker-compose Postgres for local dev and tests. Implement POST /auth/guest, /auth/magic/start
(Resend, with a console mailer in dev), /auth/magic/verify (merge guest data), /auth/crazygames (verify the JWT
against CrazyGames' public key; make the key URL configurable and add a test with a locally signed token), JWT
sessions, GET /me. Route tests against the test database. Plan first, implement, run pnpm test and typecheck.
```

**T15 — Weeks, buildings, rotation**

```text
Read docs/spec-server.md (weeks table, GET /week/current, GET /building/:weekId, Jobs: Rotation) and
packages/shared/src/week.ts. Implement week maths (UTC Monday start, unlock days, ranked window) in shared with tests,
tools/seed-db.ts (insert buildings from content/buildings and schedule 4 weeks), the two routes (filter the building
to unlocked floors), and jobs/rotate.ts as an idempotent per-minute job. Use an injectable clock so tests can move
time through Mon→Sun→Mon. Plan first, implement, run pnpm test and typecheck.
```

**T16 — Ranked lifecycle and validation**

```text
Read docs/spec-server.md (ranked endpoints, ranked_runs table, Jobs: Validation, Anti-cheat). Implement
/runs/ranked/start (window check, unique per user+week, server seed), /chunk (ordered append, reject gaps),
/active, /finish, /runs/dry, /boards (global, friends, practice, around=me), /results/:weekId/me, and
jobs/validate.ts using replay() from packages/sim with the stored building version. Add tools/replay-check.ts.
End-to-end test: start, upload chunks from a golden fixture, finish, validate, rank; a tampered claim is rejected;
a second start the same week fails. Plan first, implement, run pnpm test and typecheck.
```

**T17 — Client to server**

```text
Read docs/spec-client.md (Ranked run safety, Share card) and the server routes. Implement app/api.ts (typed with
shared schemas), app/session.ts (guest token on first visit), game/runner.ts (dry vs ranked; chunk upload every 2 s
with retry queue; resume an active ranked run by replaying stored inputs instantly; offline finish stored in
localStorage), the sign-in gate, real week screen data and boards, friends (show my code, add by code), the walk-in
screen with the live counter, ranked results, debrief from /results, and ui/share.ts with the exact share card format.
Plan first, implement, run pnpm test and typecheck.
```

**T18 — Platform layer and ads**

```text
Read docs/spec-money.md (Platform interface, Ad placements, rules). Implement platform/index.ts, site.ts and
crazygames.ts using the CrazyGames HTML5 SDK v3 (init, loading and gameplay events, ad.requestAd midgame/rewarded with
callbacks, banner, user auth prompt and getUserToken → /auth/crazygames). Two Vite modes: site and crazygames (only
the latter includes the SDK script). Add the 4 placements with every rule as code: no ads in runs/walk-in/ranked
results, midgame only when leaving dry results, never rewarded and midgame in one scene, audio muted and sim paused
during ads. Unit-test the placement rules with a fake platform. Plan first, implement, run pnpm test and typecheck.
```

**T19 — Shop, Loot, Stripe**

```text
Read docs/spec-money.md (Loot, Catalog, Stripe flow) and the shop routes in docs/spec-server.md. Implement
packages/shared/src/catalog.ts, Loot earning on the server (dry finish first 10/day, shot taken, clean bonus),
/shop/catalog, /shop/buy-with-loot (transaction), /shop/checkout (Stripe Checkout Session), /webhooks/stripe
(signature check, idempotent grant), /rewards/claim (3/day), /me/equip, and the shop screen with a rotating
character preview. Tests: idempotent webhook, Loot can't go negative, 4th reward refused, can't equip unowned items.
Plan first, implement, run pnpm test and typecheck.
```

**T20 — PS2 look and audio**

```text
Read docs/spec-client.md (PS2 pass, Lighting, Audio). Implement render/ps2.ts (full-screen pass on the 854×480 target:
4×4 Bayer dither, 5-6-5 quantisation, faint alternating-line shimmer, linear fog; optional low-res bloom toggled in
settings), nearest-filtered textures, the sodium-orange/teal room lighting, and audio/audio.ts (Web Audio, music per
screen group, SFX from SimEvents, mute on ad start). Keep 60 fps on integrated graphics; report draw calls and frame
time before and after. Plan first, implement, run pnpm test and typecheck.
```

**T21 — Analytics and errors**

```text
Read docs/spec-analytics.md. Implement packages/shared/src/events.ts as a typed union of every event and its
properties, apps/client/src/analytics.ts (PostHog, build tag on every event, no-op in tests), server-side events for
purchases and validation, and Sentry on client and server. Add a dev-only overlay listing events as they fire.
Plan first, implement, run pnpm test and typecheck.
```

**T22 — Content, polish, deploy, submit**

```text
Read docs/brief.md and section 3's definition of done (in README). Help me finish launch: validate buildings 002–004
(I will author them in Tiled), run a performance pass (bundle size report, lazy-load building assets, keep initial
download under 10 MB), add a Playwright smoke test (load → rookie job → dry run start), write deploy configs for
Cloudflare Pages (client, both modes) and Railway/Render (server + Postgres + migrations on deploy), and produce the
CrazyGames build zip with a checklist against their requirements. List every remaining gap.
Plan first, implement, run pnpm test and typecheck.
```

**If you only have a chat assistant (no repo access):** paste CLAUDE.md, brief.md and the one relevant spec file at the start of each conversation, then the ticket prompt, and ask for complete files rather than fragments. Run tests yourself and paste failures back verbatim. Expect it to take about twice as long.

## 14. Assets

Buy or download most assets and make only the signature pieces yourself: the masks and one vault set piece per building. Budget about $300–800 [ASSUMPTION]; the $100 in the proposal covers hosting only.

| Asset | Count for MVP | Source | Est. cost |
| --- | --- | --- | --- |
| Modular building kit (walls, floors, doors, windows, stairs, vault door, desks, crates) | 1 kit, ~60 pieces | Kenney or Quaternius low-poly packs (CC0), restyled with your own low-res textures | $0–50 |
| Characters: crew member, guard, police | 3 rigged models, 1,000–3,000 triangles | Quaternius CC0 characters or a low-poly marketplace pack; check the licence allows commercial games | $0–60 |
| Animations | Idle, walk, run, sneak, interact, caught | Mixamo (free with an Adobe account) retargeted to your rigs | $0 |
| Masks | 13 (default + 12 shop) | Model yourself in Blender: simple shapes, 200–600 triangles each, distinct silhouettes; or commission a freelancer | $0–400 |
| Vault set pieces | 4 (one per building) | Hand-made in Blender from the kit | $0 |
| Getaway vehicles | Van, helicopter, boat | Low-poly CC0 packs | $0–30 |
| Textures | Wall, floor, metal, marble, glass at 64–128 px | Hand-painted or downscaled CC0 textures (e.g. ambientCG), dithered | $0 |
| UI font | 1 display + 1 body | Google Fonts (Open Font License): a chunky display face and a clean sans | $0 |
| Music | 3 loops: menu, infiltrate, getaway (2000s drum and bass / UK garage feel) | Royalty-free loop packs with a game licence, or a freelance composer | $50–250 |
| SFX | ~30: footsteps, doors, dial clicks, drill, alarm stinger, sirens, gadget sounds | Kenney audio (CC0), freesound.org (filter to CC0), your own recordings | $0–30 |
| Logo and share-card art | 1 | Make in a design tool once the name is cleared | $0 |

**Rules:** keep a `CREDITS.md` with every asset, its source URL and licence. No real banks, brands, logos, console menus or console start-up sounds. Compress textures (KTX2 or small PNGs) and use Draco-compressed GLBs to stay inside the 10 MB budget.

## 15. Launch and revenue plan

Launch on your own site first, so your Instagram audience sees the real game and you can fix the loop. Then put the ad-enabled build on CrazyGames for volume, and keep the Monday rotation and results posts going every week. In the Base case that reaches about $2,000–$2,600 a month net by Month 12, against running costs of about $50–100.

### Launch sequence

| When | Step | Money switched on |
| --- | --- | --- |
| Weeks 10–11 | Closed beta on your site (and itch.io) for your Instagram audience; two full weekly cycles | Stripe in test mode; real purchases for beta testers at the end |
| Week 12 | Public launch on your own site: reel of the walk-in moment, share-card call to action, Reddit posts | Cosmetics (Stripe live) |
| Week 12–13 | Submit the CrazyGames build. It starts as a Basic Launch to a limited audience; a Full Launch needs full SDK integration and QA, after which monetization and revenue share begin ([CrazyGames docs](https://docs.crazygames.com)) | Ads after Full Launch |
| After good ad results | Ask CrazyGames about in-game purchases (invite-based, through Xsolla) ([Cinevva guide](https://app.cinevva.com/guides/publish-game-crazygames)) | Cosmetics on the portal |
| Ongoing, weekly | Monday: results post and a top-run clip; Thursday: "shot window opens tomorrow" story; Friday: streamer "One Shot Live" outreach | — |
| Month 2–3 | Apply for Google H5 Games Ads for your own site; add the Planner subscription only if week-4 return ≥ 15% | Optional site ads; subscription |

### Revenue at Month 12 (Option C, monthly net)

| Scenario | Own site players / cosmetics | CrazyGames players / ads | CrazyGames cosmetics (once invited) | Total |
| --- | --- | --- | --- | --- |
| Bear | 1,100 / $68 | 5,000 / $90 | $0 | **~$160** |
| Base | 8,800 / $1,412 | 20,000 / $540 | $630 | **~$1,950–$2,580** |
| Bull | 72,600 / $24,879 | 150,000 / $4,050 | $4,725 | **~$33,650** |

Own-site figures come from the assessment model. Portal figures assume DAU/MAU 0.15, $0.006 net ad revenue per daily player, and 0.5% portal payers at $9 with a 70% share [ASSUMPTION].

**Running costs:** server + database $10–25, domain ~$15/year, Resend/PostHog/Sentry free tiers, Stripe fees per sale. About $50–100 a month until ~50,000 monthly players.

### Pre-launch checklist

- [ ] Counsel has reviewed the age target (13+ vs 16+), terms, privacy policy and refund policy
- [ ] Trademark search done for the name; domain and social handles secured
- [ ] Privacy policy and terms pages live; PostHog in cookieless mode or behind a consent banner for EU/UK visitors
- [ ] Stripe Tax enabled or a merchant of record chosen; refund process written down
- [ ] 4 buildings converted, validated and scheduled; rookie job tested by 5 people who have never seen the game
- [ ] 100% of beta ranked runs validated with zero mismatches
- [ ] CrazyGames requirements checklist passed in their QA tool (ads, loading events, no ads during play, initial load ≤ 50 MB)
- [ ] Database backups on; Sentry alerts to your phone; rate limits on auth and run endpoints
- [ ] Support email and an in-game "report a bug" link
- [ ] Launch reel, share-card mock-up and Monday results template ready

## Sources

Accessed November 28–29, 2026. Revenue figures for ONE JOB are estimates from the companion assessment, [ONE JOB — commercial assessment](https://claude.ai/artifact/DQCtXW6jyGrqwMBmqfHcx2).

- CrazyGames: [HTML5 SDK v3 overview](https://docs.crazygames.com/sdk/html5-v3/intro) · [User module](https://docs.crazygames.com/sdk/html5-v3/user) · [Video ads](https://docs.crazygames.com/sdk/html5-v3/video-ads) · [Advertisement requirements](https://docs.crazygames.com/requirements/ads/) · [Ads guidelines](https://crazygames-prod.firebaseapp.com/general/ads-guidelines) · [Account integration](https://docs.crazygames.com/requirements/account-integration/) · [Developer docs](https://docs.crazygames.com)
- Portal terms and monetization: [Cinevva, CrazyGames guide](https://app.cinevva.com/guides/publish-game-crazygames) · [Cinevva, web monetization](https://app.cinevva.com/guides/web-game-monetization) · [AppLixir, rewarded eCPM benchmarks](https://www.applixir.com/?p=4354) · [Playgama, HTML5 monetization](https://playgama.com/blog/2026/04/15/10-ways-to-monetize-html5-games-that-actually-work-in-2026/)
- Google ads for your own site: [H5 Games Ads beta](https://developers.google.cn/ad-placement/docs/beta?hl=th) · [Ad Placement API](https://developers.google.com/ad-placement/apis)
- Payments: [Stripe Canada pricing](https://www.stripe.com/en-ca/pricing)
