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
| Interact (doors, loot, keycards) | Hold E or Space |
| Vault lock | Left-click, E or Space as each green arc crosses the marker; Shift+E drills |
| Select gadget | 1–4 |
| Throw gadget | Left-click a tile (the cursor tile is highlighted; out of range shows red). At the vault lock a left click checks the ring instead |
| Restart (paused dry runs) | R |
| Pause (dry runs only) | Esc |

Every action except Esc can be rebound in Profile → Controls (`game/keys.ts`, `ui/screens/controls.ts`): two slots per action, keys or mouse buttons, saved with the settings and used from the next run. Binding a key already in use moves it. Prompts and rookie hints name the bound keys.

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
Title → Shop | Profile (your name on the boards, friend code, settings)
```

| Screen | Contents |
| --- | --- |
| Title | Logo, "Play", "Shop", "Profile"; this week's #1 take and how many crews have gone in |
| Week | Building name and art; "The job": every floor (ways in, vault, guards, cameras) and the getaways, all open from Monday; your practice best; friends practice board; global board (top 10 + you); "Dry run" always; "Take your shot" Fri–Sun only, or "Shot taken: $X, rank #Y" |
| Rookie job | 60-second scripted mini-building teaching move, sneak, a door, one guard, the vault lock, one bag, the exit. Ends with an instant practice score |
| Walk-in | Entry point, equipped mask, "ONE SHOT. Ready?" with a 3-second hold-to-confirm, live counter ("18,402 crews have gone in this week. #1: $6.02M") |
| HUD | Heat bar, police clock (appears when started), bags and carried value, gadget slots with charges, noise indicator, floor name. At a closed red or blue door without its keycard: "BLUE KEYCARD NEEDED" in the door's colour. At the vault door: the lock (`ui/lock-ring.ts`, an SVG of three rings and the marker; the active ring is drawn between the last two views, solved rings glow green) and the keys to press |
| Results | Big score in points, with its working underneath ("$864,000 kept ×1.70 speed (3:00)", or "no speed bonus when caught"), escaped / caught, Clean badge, provisional rank, split times; buttons: share, debrief, back. The phase times always add up to the run: a run that skips the vault is infiltrate (to the last bag) then getaway; time at a lock that never opened is crack |
| Debrief | Per phase: your time vs the player above you vs #1; money left in the vault; the free tip first ("Practice the vault lock in dry runs"), then any relevant cosmetic, never a power item |
| Shop | Masks grid: price or Loot cost, owned/equipped state, preview on a rotating character; Founder Pack banner |
| Sign-in gate | Portal: CrazyGames login prompt. Site: email magic link. Explains why: "One shot per person. Sign in to lock yours in." |

## Share card

Text only, copied to the clipboard, pastes anywhere:

```text
ONE JOB #12 · 4,180,000 pts · Clean getaway
🟩🟩🟨🟥  #312 of 18,402
one-job.dev/12
```

One square per phase (infiltrate, crack, loot, getaway): green = faster than the week's median, yellow = within 20%, red = slower or where money was lost. The link uses the game's domain, one-job.dev; the site must serve the game at any path (a single-page fallback), so one-job.dev/12 opens it.

## Ranked run safety

- `runner.ts` calls `POST /runs/ranked/start` first; the shot is spent from that moment.
- Every 2 seconds it uploads the new input chunk with its starting tick. Failed uploads queue and retry with backoff; the run keeps going.
- On load, if the server reports a started-but-unfinished ranked run, the client fetches the stored inputs, replays them instantly with the sim, and continues from that tick.
- On finish, it posts the claimed score, ticks and final hash. If offline, it stores them in localStorage and retries on next load.

## Audio

Web Audio wrapper (`audio.ts`): one looping track per screen group (menu, infiltrate, getaway), SFX triggered by `SimEvent`s (footstep, door, alert sting, lock ring hit and miss, drill, alarm stinger, siren). All audio mutes when an ad starts and resumes after.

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

## T20 implementation notes (PS2 look and audio)

- **PS2 pass** (`render/ps2.ts`): the world renders into the 854×480 target with a depth texture. One full-screen shader then replaces the plain upscale and draws straight to the canvas, working on the target's pixel grid so the upscale stays nearest-filtered. In order: linear fog from depth (an orthographic depth buffer is linear in distance), linear → sRGB, a 3% alternating-line shimmer whose lines swap each frame (held still under `prefers-reduced-motion`), then a 4×4 Bayer dither into 5-6-5. The fog colour is a dark teal haze (`#15232a`, up to 65%). Its range follows the zoom level, so the player and the area in front stay clear and the top edge fades. JS copies of the maths (`quantise565`, `fogRange`, …) are what the tests check.
- **Bloom** (`render/bloom.ts`): three's `UnrealBloomPass` (from `three/examples`, no new dependency), run directly on the world target at half its size (strength 0.55, threshold 0.82), before the PS2 pass. The Profile toggle is read when each run starts.
- **Lighting** (`render/room-light.ts`): the building JSON has no lights, and changing it or the converter is off-limits, so the client bakes room light from the tile grid when a floor's level is built. Rooms are 4-connected floor/stairs regions bounded by walls, doors and glass. The vault's rooms are teal. The other rooms alternate across doors and glass, starting with the largest room in sodium orange. Lamps sit on a 5-tile grid in each room, or in its middle tile if the grid misses it, and fall off over 4.5 tiles inside their own room. Walls take the mean of the room tiles around them. The result goes into per-instance colours (the instanced form of vertex colours), so it costs nothing per frame. The bake reads the building as authored, so an opened door or cut glass never re-lights a room. The ambient light is a cool teal and the sun a warm sodium, so characters and props share the two-tone. The alarm wash still recolours both lights.
- **Audio** (`audio/`): `audio.ts` is the Web Audio engine (master → music and SFX buses; volume² from settings, applied at once; mutes stack by reason). It mutes when `ads.onMute` reports an ad on screen and when the tab is hidden. The context is created on the first pointer or key press, which is when browsers allow sound. Files are fetched and decoded on first use. A one-shot whose buffer isn't ready is dropped, not played late. Music crossfades over 0.8 s. `music.ts`: menus share one track, while the walk-in, resume and runs play infiltrate. `run-sound.ts` switches to getaway once the vault opens or the police clock starts, keeps the drill, alarm and siren loops in step with the view (silent while paused), and preloads every SFX when a run starts. `cues.ts` maps SimEvents to sounds: footsteps (alternating walk/run, soft sneak), plain vs keycard doors, glass, pickups, gadgets, guard suspicion / alert sting / gave up, camera alarm, heat blips (at most once a second), lock ring locked in (dial-correct) / jammed (dial-lockout), drill, vault open + alarm stinger, police clock, siren pass, escape and caught. World sounds are panned by their screen side and fade over 16 tiles; other floors are muffled. Menu buttons click, and selecting a gadget blips.
- **Performance** (Intel HD 520, headless Edge on D3D11, 1203×676 canvas, building 1 dry run at the entry, uncapped frame rate, mean of 3 alternating runs): before 3.8 ms/frame and 18 draws; after with bloom off 4.3 ms and 18 draws; after with bloom on 5.3 ms and 31 draws (13 bloom passes). With vsync on: 60 fps held, p99 17.9 ms.

## Building redesign notes (open all week, furnished, harder)

- The whole building is open for dry runs from Monday; the week screen's "The job" lists each floor (ways in, vault, guards, cameras) and the getaways instead of unlock countdowns. One ranked shot, Fri–Sun, as before.
- **Furniture** (`render/decor.ts`): the building's `decor` (catalog `@one-job/shared/decor`) as one `InstancedMesh` per (kind, model part) per floor, built on first visit; only the player's floor is shown (about 30–60 extra draw calls). Bare cover tiles get a crate. Pieces take their tile's baked room light; pieces taller than 0.8 between the camera and the player drop to knee height like the walls. Placeholder boxes stand in without the kit.
- **Floor info** (`render/floor-info.ts`, once per floor as authored): baked light, outdoor tiles (rooms that reach the map edge: the street and yard draw as concrete ground) and drawn tiles (a wall with no open tile among its 8 neighbours is void and not drawn, so upper floors float over the street). Cover draws as floor under its furniture, and furniture never splits a room for lighting.
- **Dev spawn**: `?spawn=floor,x,y` (dev builds) starts dry runs on that tile, for checking a building; such runs are never submitted.
- Measured on Intel HD 520 at the entries and on each floor: 74–100 draw calls, 60 fps held with vsync.

