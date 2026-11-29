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
