# Client spec (`apps/client`)

> Source: ONE JOB — MVP build plan, section 8 (2026-11-28). Keep this file in sync with the plan.

The client draws what the simulation says and sends inputs; it never decides outcomes. A first-time visitor must be playing within 20 seconds.

## Game loop

- `loop.ts` runs the sim at a fixed 30 ticks per second with an accumulator, and renders every animation frame, interpolating positions between the previous and current `RunView` (alpha = accumulator ÷ tick length).
- If a frame takes longer than 250 ms, cap catch-up at 8 ticks so the browser never freezes.
- Dry runs pause when the tab is hidden or Esc is pressed. Ranked runs have no pause menu; the sim stops while the tab is hidden and resumes when visible (thinking time doesn't change the outcome; execution does).

## Controls (desktop)

| Action | Key |
| --- | --- |
| Move | WASD or arrow keys |
| Run / sneak | Hold Shift / toggle C |
| Interact (doors, loot, keycards, vault dial press) | Hold E (dial: tap E or Space) |
| Select gadget | 1–4 |
| Throw gadget | Left-click a tile (the cursor tile is highlighted; out of range shows red) |
| Pause (dry runs only) | Esc |

## Rendering and the PS2 look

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

## Screens and flow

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

## Share card

Text only, copied to the clipboard, pastes anywhere:

```text
ONE JOB #12 · $4.18M · Clean getaway
🟩🟩🟨🟥  #312 of 18,402
one-job.gg/12
```

One square per phase (infiltrate, crack, loot, getaway): green = faster than the week's median, yellow = within 20%, red = slower or where money was lost. The domain is a placeholder until you clear the name.

## Ranked run safety

- `runner.ts` calls `POST /runs/ranked/start` first; the shot is spent from that moment.
- Every 2 seconds it uploads the new input chunk with its starting tick. Failed uploads queue and retry with backoff; the run keeps going.
- On load, if the server reports a started-but-unfinished ranked run, the client fetches the stored inputs, replays them instantly with the sim, and continues from that tick.
- On finish, it posts the claimed score, ticks and final hash. If offline, it stores them in localStorage and retries on next load.

## Audio

Web Audio wrapper (`audio.ts`): one looping track per screen group (menu, infiltrate, getaway), SFX triggered by `SimEvent`s (footstep, door, alert sting, dial click, drill, alarm stinger, siren). All audio mutes when an ad starts and resumes after.

## Performance budget

Initial download ≤ 10 MB (JS ≤ 1 MB gzipped, models and textures lazy-loaded per building); title on screen within 2 s on broadband; 60 fps on integrated graphics at 854×480 internal resolution; under 400 draw calls.

## T17 implementation notes (client ↔ server)

- `app/api.ts` is the only HTTP code: every response is parsed with its shared zod schema; failures are `ApiError` (`network` when no answer arrived; `retryable` for network, 5xx and 429). The server URL is `VITE_API_URL` (`apps/client/.env.example`); without it, dev builds use `http://127.0.0.1:8787` and production builds same-origin `/api`.
- `app/session.ts`: a guest token on the first visit (`POST /auth/guest`), kept in `localStorage` (`onejob.session`). A sign-in email links to `APP_URL/?magic=<token>`; `main.ts` removes the parameter from the address bar and the client verifies it with the guest as bearer, so practice data merges. Other tabs pick up the new token through the `storage` event, so the tab waiting on the sign-in gate moves on by itself. Offline, the game still plays: dry runs use the bundled building on the local calendar and nothing is submitted (`?day=` / `?floors=` only apply then).
- Week data (`app/week-data.ts`): `GET /week/current`, the served building (`GET /building/:weekId`, which dry runs play and `POST /runs/dry` replays), the global ranked board, the friends practice board and, for signed-in players, `GET /results/:weekId/me`. Countdowns use the server clock (skew from `serverTime`). Finished dry runs go to `POST /runs/dry`; the results screen shows the practice-board answer.
- Ranked (`game/runner.ts`, `game/uploader.ts`): the walk-in's 3-second hold calls `POST /runs/ranked/start`. If that answer is lost, the client asks `GET /runs/ranked/active` before saying the shot is not spent. Every 2 s the unacknowledged inputs go up from the server's `lastTick` (at most 3,000 ticks per chunk). A failed upload stays queued and retries with backoff (1, 2, 4, 8, 16, then 30 s) while play continues. `out_of_order` re-syncs from `/active`. At the end, the claim (score, ticks, hash) and every input are saved in `localStorage` (`onejob.pendingFinish`) before anything is sent. Then the rest of the inputs upload and the finish posts, retrying while the page is open. On the next load a saved finish is delivered first, and that shot is never offered for resume, because resuming would replay it from an earlier tick. Otherwise a started shot shows the Resume screen, which replays the stored inputs instantly and continues from that tick. The ranked run has no pause menu; the sim stops while the tab is hidden.
- Share card (`ui/share.ts`): exactly the format above. Squares come from the player's phase ticks against `medians` from `GET /results` (green: faster; yellow: at most 20% slower; red: slower than that, never reached, or where money was lost: money left in the vault (loot), caught (getaway)). With no validated run yet, a reached phase is green. The rank is the validated one when there is one, else provisional; "of" is the crews count. Copy uses the async clipboard with a hidden-textarea fallback.
- Friends live on the Profile screen: signed-in players see their code, add by code and see the list; guests are asked to sign in (their code would vanish on sign-in).
- Screens added: sign-in gate (email magic link; the CrazyGames prompt comes with T18), walk-in, resume, ranked results, ranked debrief (`GET /results`: you vs the crew above vs #1 per phase).
