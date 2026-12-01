# Game simulation spec (`packages/sim`)

> Source: ONE JOB — MVP build plan, section 7 (2026-11-28). Keep this file in sync with the plan.

The simulation is a pure function of (building, seed, entry point, inputs). The same inputs always give the same score, in any browser and on the server. Every number below is a starting value in `constants.ts`; tune it in playtests, but never introduce floating-point maths.

## Determinism rules (non-negotiable)

1. All state is integers. Positions are in sub-tile units: **1 tile = 1,000 units**. Money is stored in **thousands of dollars** (cash bag = 250); the score is in whole dollars.
2. Division uses `Math.trunc(a / b)`. Never `Math.sin`, `cos`, `sqrt`, `atan2`, `pow` or `random` at runtime. Use the committed integer tables in `fixed.ts` (cos/sin × 1000 for 0–359°) and an integer `isqrt`.
3. No `Date`, no `performance.now()`, no reading anything outside the arguments. Randomness only from `rng.ts` (xorshift32 seeded with the run seed).
4. Iterate guards, cameras and loot in array order. Pathfinding visits neighbours in a fixed order: N, E, S, W, NE, SE, SW, NW.
5. `hash(state)` returns a 32-bit FNV-1a hash of all state fields. Tests compare hashes every 100 ticks between a live run and its replay.

## Time and inputs

- Fixed tick: **30 ticks per second**. Hard cap 18,000 ticks (10 minutes); hitting it counts as caught.
- One `Input` per tick, packed into a 32-bit integer: move direction 0–8 (4 bits, 0 = none), sneak (1), run (1), interact held (1), gadget slot 0–4 (3 bits, 0 = none), target tile x (8) and y (8, only meaningful when a gadget fires).
- `encodeInputs` run-length encodes the integers as [value, count] varints, then base64. A 5-minute run is typically under 4 KB.

## Building format (output of the Tiled converter)

```ts
type Building = {
  id: string; name: string; version: number;
  floors: Floor[];                 // index 0 = ground
  unlockDay: number[];             // per floor: 0=Mon,1=Tue,2=Wed (content uses 0 for every floor); getaway routes on EXITS_UNLOCK_DAY = 0 (Mon)
  entries: { name: string; floor: number; x: number; y: number }[];   // 2 per building
  guards: { id: string; floor: number; patrol: [number, number][]; facing: number }[];
  cameras: { floor: number; x: number; y: number; angleMin: number; angleMax: number; period: number }[];
  keycards: { color: 'red' | 'blue'; floor: number; x: number; y: number }[];
  loot: { type: 'cash' | 'bonds' | 'gold'; floor: number; x: number; y: number; inVault: boolean }[];
  vault: { floor: number; doorX: number; doorY: number; code: [number, number, number] };
  exits: { type: 'van' | 'heli' | 'boat'; floor: number; x: number; y: number }[];
  policeSpawns: { floor: number; x: number; y: number }[];
  decor?: { kind: string; floor: number; x: number; y: number; rot: 0 | 90 | 180 | 270 }[]; // renderer only
};
type Floor = { width: number; height: number; tiles: number[] };   // row-major
// tile codes: 0 floor, 1 wall, 2 glass, 3 door, 4 red-locked door, 5 blue-locked door,
//             6 stairs up, 7 stairs down, 8 vault wall, 10 cover (furniture)
//             (9 = open door exists only at runtime)
```

**Cover** (10) is furniture: desks, shelves, counters, crates, parked cars. To the sim it is a wall: solid to the player and guards, and it blocks sight lines, gadget throws and guard paths. `decor` says which model stands on which tile (the catalog is `packages/shared/src/decor.ts`); the sim checks only its coordinates and rotation and otherwise ignores it.

Stairs connect the same (x, y) on adjacent floors. Locked floors (by day) are walls to the sim; the server only serves unlocked floors. Since the redesign every building opens all its floors on Monday, so in practice nothing is locked; the mechanism stays generic.

## Systems and constants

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
| **Vault: lock** | Three rings, one at a time, each with a green arc, turning past a fixed marker at the top while the player stands at the door. Ring n's arc is centred code[n] × 360 ÷ 100 degrees round it. A press (interact going down) reads the ring before this tick's turn: arc over the marker = hit, the next ring starts still (the vault opens on the third hit, silently); a miss keeps the ring, makes a 3-tile noise at the door and freezes the lock for 15 ticks | Rings turn 6, 8, 10° a tick (2 s, 1.5 s, 1.2 s a turn; the middle one anticlockwise); arcs ±20, ±16, ±14° |
| **Vault: drill** | Alternative: 450 ticks, Heat +30 at start, drill noise throughout | — |
| **Police clock** | Starts when the vault opens (or at Heat ≥ 75). Length = 2,700 − 9 × Heat ticks (90 s at Heat 0, 60 s at 100). At zero, spawn 1 + Heat ÷ 25 units at the police spawns nearest the player; they chase with BFS | Police speed 130; catch radius 600 |
| **Escape** | Player centre on an exit tile = escape; banks everything carried | Exits open from Monday |
| **Caught** | ALERT guard or police within catch radius, or the tick cap = run ends; keep 25% of carried value | — |
| **Score** | In points. Money kept = carried value in dollars: all of it on an escape (× 120 / 100 if `clean`), 25% if caught. An escape is multiplied by a speed multiplier of 1 + (18,000 − ticks) / 18,000: ×2.00 at once, ×1.70 at 3:00, ×1.50 at 5:00, ×1.00 at the tick cap. A caught run gets ×1.00. 1 point per dollar, truncated. Tie-break: fewer ticks | Cash 250, bonds 400, gold 600 (thousands); speed bonus up to +100% |
| **Splits** | Record the tick of: vault reached, vault open, last loot pickup, end. Plus money left in the vault, and the reason for any loss (caught, Clean bonus missed) | Used by the debrief |

**Tick order in** **`step.ts`:** apply input → movement → interactions and gadgets → vault → noise → cameras → guards → police → heat → catch/escape check → emit events → tick + 1.

## Public API

```ts
createRun(b: Building, o: { seed: number; entry: number; unlockedFloors: number; mode: 'rookie' | 'dry' | 'ranked' }): RunState
step(s: RunState, input: number): SimEvent[]      // mutates s; events drive sound and UI
getView(s: RunState): RunView                      // render snapshot: positions, facings, cones, smoke, heat, clock
hash(s: RunState): number
encodeInputs(inputs: number[]): string; decodeInputs(e: string): number[]
replay(b: Building, o: CreateOpts, encoded: string): { score: number; ticks: number; clean: boolean; caught: boolean; splits: Splits; finalHash: number }
```

## Tests that must exist

- Unit tests per system (movement into walls, vision cone edges, suspicion maths, dial timing, carry slowdown, police clock length).
- `determinism.test.ts`: 1,000 seeded random input sequences, live run vs `replay` hash equal every 100 ticks; also run under a second JS engine in CI if available.
- Golden fixtures: 3 recorded runs of building 1 with fixed expected score, ticks and final hash. Any change to the sim that alters them must bump `Building.version` or the sim version.
