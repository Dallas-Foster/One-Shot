// Building JSON shape (docs/spec-sim.md "Building format"), for checking untrusted JSON: content
// read by the seed script, rows read back from the database, responses read by the client.
// Mirrors the sim's `Building` type; apps/server checks at compile time that the two agree.
// The sim's validateBuilding still checks what a shape cannot (sizes, coordinates, stairs).
import { z } from 'zod';

const int = z.number().int();
const nat = int.nonnegative();

export const FloorJson = z.object({
  width: int.positive(),
  height: int.positive(),
  /** Row-major tile codes 0–8 and 10 (cover); 9 (open door) exists only at runtime. */
  tiles: z.array(nat.max(10).refine((c) => c !== 9, 'tile code 9 exists only at runtime')),
});

const spot = { floor: nat, x: nat, y: nat };

export const BuildingJson = z.object({
  id: z.string().min(1),
  name: z.string(),
  version: int.positive(),
  floors: z.array(FloorJson).min(1),
  /** Per floor: 0 = Mon, 1 = Tue, 2 = Wed. */
  unlockDay: z.array(nat),
  entries: z.array(z.object({ name: z.string(), ...spot })),
  guards: z.array(
    z.object({
      id: z.string(),
      floor: nat,
      patrol: z.array(z.tuple([nat, nat])),
      facing: nat,
    }),
  ),
  cameras: z.array(z.object({ ...spot, angleMin: nat, angleMax: nat, period: int.positive() })),
  keycards: z.array(z.object({ color: z.enum(['red', 'blue']), ...spot })),
  loot: z.array(
    z.object({ type: z.enum(['cash', 'bonds', 'gold']), ...spot, inVault: z.boolean() }),
  ),
  vault: z.object({
    floor: nat,
    doorX: nat,
    doorY: nat,
    code: z.tuple([nat, nat, nat]),
  }),
  exits: z.array(z.object({ type: z.enum(['van', 'heli', 'boat']), ...spot })),
  policeSpawns: z.array(z.object(spot)),
  /** Furnishings for the renderer (packages/shared/src/decor.ts); the sim checks coordinates. */
  decor: z.array(z.object({ kind: z.string().min(1), ...spot, rot: nat })).optional(),
});
export type BuildingJson = z.infer<typeof BuildingJson>;
