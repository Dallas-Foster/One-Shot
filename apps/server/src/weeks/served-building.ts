// What GET /building/:weekId serves: the week's building with locked floors sealed and the
// getaway hidden until Thursday (docs/spec-server.md; docs/spec-sim.md "Exits unlock Thu").
// Dry-run re-simulation (T16) must replay against this same served building.
import type { BuildingJson } from '@one-job/shared';
import { Tile, type Building } from '@one-job/sim';

// The shared zod schema and the sim type must describe the same JSON.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const schemaMatchesSim: Same<BuildingJson, Building> = true;
void schemaMatchesSim;

export interface ServeOptions {
  /** Floors open now, counted from the ground (1 … floors.length). */
  unlockedFloors: number;
  /** Thursday or later: exits are included. */
  getawayOpen: boolean;
}

/**
 * Locked floors (index ≥ unlockedFloors) keep their size so the building stays valid for the
 * sim, but become solid wall apart from the stairs landings that pair with the open floor
 * below. Everything on them is dropped. A vault on a locked floor keeps only its floor number
 * (no door position, no code). Exits are dropped until the getaway opens.
 * The sim treats locked floors as walls anyway, so this hides layouts without changing play.
 */
export function serveBuilding(b: Building, o: ServeOptions): Building {
  const open = o.unlockedFloors;
  if (!Number.isInteger(open) || open < 1 || open > b.floors.length) {
    throw new RangeError(`unlockedFloors must be 1–${b.floors.length}, got ${open}`);
  }
  const onOpen = <T extends { floor: number }>(list: readonly T[]): T[] =>
    list.filter((item) => item.floor < open);

  const floors: Building['floors'] = [];
  b.floors.forEach((f, i) => {
    const below = floors[i - 1];
    floors.push(i < open ? f : sealFloor(f, below));
  });

  const vault: Building['vault'] =
    b.vault.floor < open ? b.vault : { floor: b.vault.floor, doorX: 0, doorY: 0, code: [0, 0, 0] };

  return {
    id: b.id,
    name: b.name,
    version: b.version,
    floors,
    unlockDay: b.unlockDay.slice(),
    entries: onOpen(b.entries),
    guards: onOpen(b.guards),
    cameras: onOpen(b.cameras),
    keycards: onOpen(b.keycards),
    loot: onOpen(b.loot),
    vault,
    exits: o.getawayOpen ? onOpen(b.exits) : [],
    policeSpawns: onOpen(b.policeSpawns),
    ...(b.decor === undefined ? {} : { decor: onOpen(b.decor) }),
  };
}

/** All wall, except stairs down wherever the (served) floor below has stairs up. */
function sealFloor(f: Building['floors'][number], below: Building['floors'][number] | undefined) {
  const tiles = new Array<number>(f.width * f.height).fill(Tile.Wall);
  if (below !== undefined) {
    below.tiles.forEach((t, i) => {
      if (t !== Tile.StairsUp) return;
      const x = i % below.width;
      const y = Math.trunc(i / below.width);
      if (x < f.width && y < f.height) tiles[y * f.width + x] = Tile.StairsDown;
    });
  }
  return { width: f.width, height: f.height, tiles };
}
