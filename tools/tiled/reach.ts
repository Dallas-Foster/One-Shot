// Reachability for content validation (docs/tiled.md, Validation). A BFS over every floor at once,
// with all floors unlocked, stepping N, E, S, W only: the player's circle cannot squeeze through a
// diagonal gap between two solid tiles. Stairs link the same (x, y) on adjacent floors.
//
// The player can pass floor, stairs and plain doors (they open them), a red or blue door once a
// keycard of that colour has been reached, and the vault door once the vault is open. Glass is
// not a route: the glass cutter is optional and has limited charges.
import { Tile, type Building, type KeycardColor } from '../../packages/sim/src/types';

export type Spot = { floor: number; x: number; y: number };

/** Per floor, 1 for each reached tile (row-major). */
export type Reached = Uint8Array[];

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

function passable(
  b: Building,
  floor: number,
  x: number,
  y: number,
  keys: ReadonlySet<KeycardColor>,
  vaultOpen: boolean,
): boolean {
  const f = b.floors[floor];
  if (f === undefined || x < 0 || y < 0 || x >= f.width || y >= f.height) return false;
  switch (f.tiles[y * f.width + x]) {
    case Tile.Floor:
    case Tile.Door:
    case Tile.StairsUp:
    case Tile.StairsDown:
      return true;
    case Tile.RedDoor:
      return keys.has('red');
    case Tile.BlueDoor:
      return keys.has('blue');
    case Tile.VaultWall:
      return vaultOpen && floor === b.vault.floor && x === b.vault.doorX && y === b.vault.doorY;
    default:
      return false;
  }
}

/** Every tile reachable from `start` holding the given keycards. */
export function flood(
  b: Building,
  start: Spot,
  keys: ReadonlySet<KeycardColor>,
  vaultOpen: boolean,
): Reached {
  const reached: Reached = b.floors.map((f) => new Uint8Array(f.width * f.height));
  const queue: Spot[] = [];
  const visit = (floor: number, x: number, y: number): void => {
    const f = b.floors[floor];
    const seen = reached[floor];
    if (f === undefined || seen === undefined || !passable(b, floor, x, y, keys, vaultOpen)) return;
    const i = y * f.width + x;
    if (seen[i] === 1) return;
    seen[i] = 1;
    queue.push({ floor, x, y });
  };
  visit(start.floor, start.x, start.y);
  for (let head = 0; head < queue.length; head++) {
    const s = queue[head];
    if (s === undefined) break;
    for (let d = 0; d < 4; d++) visit(s.floor, s.x + (DX[d] ?? 0), s.y + (DY[d] ?? 0));
    const f = b.floors[s.floor];
    const tile = f?.tiles[s.y * f.width + s.x];
    if (tile === Tile.StairsUp) visit(s.floor + 1, s.x, s.y);
    if (tile === Tile.StairsDown) visit(s.floor - 1, s.x, s.y);
  }
  return reached;
}

export function isReached(b: Building, reached: Reached, s: Spot): boolean {
  const f = b.floors[s.floor];
  return f !== undefined && reached[s.floor]?.[s.y * f.width + s.x] === 1;
}

/**
 * Everything the player can reach from `start`, picking up keycards along the way: flood, collect
 * the keycards reached, and flood again with them until no new colour turns up.
 */
export function explore(
  b: Building,
  start: Spot,
  vaultOpen: boolean,
): { reached: Reached; keys: Set<KeycardColor> } {
  const keys = new Set<KeycardColor>();
  for (;;) {
    const reached = flood(b, start, keys, vaultOpen);
    const before = keys.size;
    for (const k of b.keycards) if (isReached(b, reached, k)) keys.add(k.color);
    if (keys.size === before) return { reached, keys };
  }
}

/** True if a reached tile is next to the vault door (N, E, S or W), so the player can work it. */
export function vaultDoorReached(b: Building, reached: Reached): boolean {
  const v = b.vault;
  for (let d = 0; d < 4; d++) {
    if (
      isReached(b, reached, {
        floor: v.floor,
        x: v.doorX + (DX[d] ?? 0),
        y: v.doorY + (DY[d] ?? 0),
      })
    )
      return true;
  }
  return false;
}
