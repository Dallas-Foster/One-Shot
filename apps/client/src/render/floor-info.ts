// What the renderers need to know about each floor as authored, worked out once per floor: the
// baked room light (room-light.ts), which tiles are outdoors (rooms that reach the map edge: the
// street and the yard), and which tiles are drawn at all (a wall with no open tile around it is
// solid ground outside the building, or void upstairs, and is left out).
import { Tile, type Building, type Floor } from '@one-job/sim';
import { bakeFloorLight, findRooms, outdoorRooms } from './room-light';

export type FloorInfo = {
  /** Linear r, g, b per tile. */
  light: Float32Array;
  /** 1 where the tile belongs to an outdoor room. */
  outdoor: Uint8Array;
  /** 1 where the tile is drawn. */
  drawn: Uint8Array;
};

/** Walls with no non-wall tile among their 8 neighbours are not drawn. */
export function drawnTiles(f: Floor): Uint8Array {
  const out = new Uint8Array(f.tiles.length);
  for (let c = 0; c < f.tiles.length; c++) {
    if (f.tiles[c] !== Tile.Wall) {
      out[c] = 1;
      continue;
    }
    const x = c % f.width;
    const y = Math.trunc(c / f.width);
    for (let dy = -1; dy <= 1 && out[c] === 0; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= f.width || ny >= f.height) continue;
        if (f.tiles[ny * f.width + nx] !== Tile.Wall) {
          out[c] = 1;
          break;
        }
      }
  }
  return out;
}

export function floorInfo(f: Floor, vaultDoor: { x: number; y: number } | null): FloorInfo {
  const rooms = findRooms(f);
  const outside = outdoorRooms(f, rooms);
  const outdoor = new Uint8Array(f.tiles.length);
  rooms.id.forEach((r, c) => {
    if (outside.has(r)) outdoor[c] = 1;
  });
  return { light: bakeFloorLight(f, vaultDoor, rooms), outdoor, drawn: drawnTiles(f) };
}

/** Floor info for a building, computed on first use and kept. */
export function floorInfoCache(b: Building): (floor: number) => FloorInfo | null {
  const cache = new Map<number, FloorInfo>();
  return (floor) => {
    const f = b.floors[floor];
    if (f === undefined) return null;
    let info = cache.get(floor);
    if (info === undefined) {
      const v = b.vault.floor === floor ? { x: b.vault.doorX, y: b.vault.doorY } : null;
      cache.set(floor, (info = floorInfo(f, v)));
    }
    return info;
  };
}
