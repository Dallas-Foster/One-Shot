// Content rules for a converted building (docs/tiled.md, Validation), on top of the sim's own
// structural checks (validateBuilding: sizes, tile codes, coordinates, stairs pairing).
import { DECOR, footprint, isDecorKind } from '../../packages/shared/src/decor';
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

  // The whole building is open from Monday (docs/brief.md): no floor waits for a later day.
  b.unlockDay.forEach((d, i) => {
    if (d !== 0) errors.push(`floor ${i} must open on Monday (unlockDay 0), has ${d}`);
  });

  const v = b.vault;
  const door = { floor: v.floor, x: v.doorX, y: v.doorY };
  if (
    b.floors[v.floor]?.tiles[v.doorY * (b.floors[v.floor]?.width ?? 0) + v.doorX] !== Tile.VaultWall
  ) {
    errors.push(`vault door ${at(door)} must be a vault wall tile`);
  }

  checkGuardRoutes(b, errors);
  checkDecor(b, errors);
  checkDoors(b, errors);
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

/**
 * Doors (docs/tiled.md, Validation): every door, red door and blue door has walkable floor (or
 * stairs) on both sides across its wall, so furniture never blocks one.
 */
export function checkDoors(b: Building, errors: string[]): void {
  const walk = (t: number | undefined): boolean =>
    t === Tile.Floor || t === Tile.StairsUp || t === Tile.StairsDown;
  b.floors.forEach((f, floor) => {
    const at = (x: number, y: number): number | undefined =>
      x < 0 || y < 0 || x >= f.width || y >= f.height ? undefined : f.tiles[y * f.width + x];
    f.tiles.forEach((t, i) => {
      if (t !== Tile.Door && t !== Tile.RedDoor && t !== Tile.BlueDoor) return;
      const x = i % f.width;
      const y = Math.trunc(i / f.width);
      const ns = walk(at(x, y - 1)) && walk(at(x, y + 1));
      const ew = walk(at(x - 1, y)) && walk(at(x + 1, y));
      if (!ns && !ew) {
        errors.push(`door (${x}, ${y}) on floor ${floor} is blocked: it needs floor on both sides`);
      }
    });
  });
}

/**
 * Decor (docs/tiled.md, Decor): a known kind; solid pieces stand wholly on cover tiles and never
 * overlap; walkable pieces stand wholly on plain floor. Cover tiles may stay bare (the renderer
 * shows a crate).
 */
function checkDecor(b: Building, errors: string[]): void {
  const taken = new Set<string>();
  (b.decor ?? []).forEach((d, i) => {
    const what = `decor[${i}] (${d.kind}) ${at(d)}`;
    if (!isDecorKind(d.kind)) {
      errors.push(`${what}: unknown kind (kinds: ${Object.keys(DECOR).join(', ')})`);
      return;
    }
    const def = DECOR[d.kind];
    const f = b.floors[d.floor];
    for (const t of footprint(def, d)) {
      const code =
        f === undefined || t.x >= f.width || t.y >= f.height ? null : f.tiles[t.y * f.width + t.x];
      const tile = at({ floor: d.floor, ...t });
      if (code === null || code === undefined) errors.push(`${what}: ${tile} is off the floor`);
      else if (def.solid && code !== Tile.Cover)
        errors.push(`${what}: solid decor needs a cover tile at ${tile}`);
      else if (!def.solid && code !== Tile.Floor)
        errors.push(`${what}: walkable decor needs a floor tile at ${tile}`);
      if (!def.solid) continue;
      const key = `${d.floor}:${t.x}:${t.y}`;
      if (taken.has(key)) errors.push(`${what}: overlaps other solid decor at ${tile}`);
      taken.add(key);
    }
  });
}
