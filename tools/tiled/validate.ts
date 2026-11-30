// Content rules for a converted building (docs/tiled.md, Validation), on top of the sim's own
// structural checks (validateBuilding: sizes, tile codes, coordinates, stairs pairing).
import { isSolid, validateBuilding } from '../../packages/sim/src/building';
import { clearLine } from '../../packages/sim/src/los';
import { Tile, type Building } from '../../packages/sim/src/types';
import { explore, isReached, vaultDoorReached, type Spot } from './reach';

export const REQUIRED_ENTRIES = 2;
export const MIN_EXITS = 2;
/** The rookie job (docs/tiled.md, Rookie job) is a tutorial with one way in and one way out. */
export const ROOKIE_ID = 'rookie';

const at = (s: Spot): string => `(${s.x}, ${s.y}) on floor ${s.floor}`;

/** Every problem with the building; an empty list means it can ship. */
export function checkBuilding(b: Building): string[] {
  const errors = validateBuilding(b);
  if (errors.length > 0) return errors; // the checks below assume coordinates are in range

  if (b.id === ROOKIE_ID) {
    if (b.entries.length < 1) errors.push('needs at least 1 entry, has 0');
    if (b.exits.length < 1) errors.push('needs at least 1 exit, has 0');
  } else {
    if (b.entries.length !== REQUIRED_ENTRIES) {
      errors.push(`needs exactly ${REQUIRED_ENTRIES} entries, has ${b.entries.length}`);
    }
    if (b.exits.length < MIN_EXITS)
      errors.push(`needs at least ${MIN_EXITS} exits, has ${b.exits.length}`);
  }

  const v = b.vault;
  const door = { floor: v.floor, x: v.doorX, y: v.doorY };
  if (
    b.floors[v.floor]?.tiles[v.doorY * (b.floors[v.floor]?.width ?? 0) + v.doorX] !== Tile.VaultWall
  ) {
    errors.push(`vault door ${at(door)} must be a vault wall tile`);
  }

  checkGuardRoutes(b, errors);
  b.entries.forEach((e) => checkReach(b, e, errors));
  return errors;
}

/** From one entry: the vault door, every exit and all loot, with the vault shut and then open. */
function checkReach(b: Building, entry: Building['entries'][number], errors: string[]): void {
  const from = `from entry "${entry.name}"`;
  const shut = explore(b, entry, false);
  const open = explore(b, entry, true);
  if (!vaultDoorReached(b, shut.reached)) {
    errors.push(
      `vault door ${at({ floor: b.vault.floor, x: b.vault.doorX, y: b.vault.doorY })} is not reachable ${from}`,
    );
  }
  b.exits.forEach((x, i) => {
    if (!isReached(b, open.reached, x))
      errors.push(`exits[${i}] (${x.type}) ${at(x)} is not reachable ${from}`);
  });
  b.loot.forEach((l, i) => {
    const what = `loot[${i}] (${l.type}) ${at(l)}`;
    if (l.inVault) {
      if (isReached(b, shut.reached, l))
        errors.push(`${what} is marked inVault but is reachable with the vault shut`);
      else if (!isReached(b, open.reached, l))
        errors.push(`${what} is not reachable ${from} even with the vault open`);
    } else if (!isReached(b, shut.reached, l)) {
      errors.push(
        `${what} is not reachable ${from}${isReached(b, open.reached, l) ? ' without opening the vault (set inVault)' : ''}`,
      );
    }
  });
}

/**
 * Guards walk straight from waypoint to waypoint (looping back to the first) and ignore
 * collisions, so every tile on each leg must be walkable with doors shut: otherwise a guard would
 * walk through a wall or a closed door.
 */
function checkGuardRoutes(b: Building, errors: string[]): void {
  b.guards.forEach((g) => {
    const f = b.floors[g.floor];
    if (f === undefined || g.patrol.length < 2) return;
    g.patrol.forEach((from, i) => {
      const to = g.patrol[(i + 1) % g.patrol.length];
      if (to === undefined) return;
      const hit = { x: 0, y: 0 };
      const clear = clearLine(from[0], from[1], to[0], to[1], (x, y) => {
        hit.x = x;
        hit.y = y;
        return isSolid(f.tiles[y * f.width + x] ?? Tile.Wall);
      });
      if (!clear) {
        errors.push(
          `guard "${g.id}" leg (${from[0]}, ${from[1]}) → (${to[0]}, ${to[1]}) crosses a solid tile at (${hit.x}, ${hit.y})`,
        );
      }
    });
  });
}
