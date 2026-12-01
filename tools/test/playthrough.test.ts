// Every weekly building can actually be played: from each entry the bot (the real sim, guards and
// cameras removed) takes both keycards, opens every door on its way, cracks the vault, bags vault
// loot and escapes by each exit; and every door in the building can be walked through both ways.
import { describe, expect, it } from 'vitest';
import type { Building } from '../../packages/sim/src/types';
import { readWeeklyBuildings } from '../seed-db';
import { Tile } from '../../packages/sim/src/types';
import { checkDoors } from '../tiled/validate';
import { PlaythroughBot } from './playthrough';

const buildings = readWeeklyBuildings() as Building[];

describe.each(buildings.map((b) => ({ id: b.id, b })))('$id playthrough', ({ b }) => {
  it('has floor on both sides of every door', () => {
    const errors: string[] = [];
    checkDoors(b, errors);
    expect(errors).toEqual([]);
  });

  it('lets the player walk through every door, both ways', () => {
    const doors = b.floors.flatMap((f, floor) =>
      f.tiles.flatMap((t, i) =>
        t === Tile.Door || t === Tile.RedDoor || t === Tile.BlueDoor
          ? [{ floor, x: i % f.width, y: Math.trunc(i / f.width) }]
          : [],
      ),
    );
    expect(doors.length).toBeGreaterThan(8);
    for (const d of doors) {
      const bot = new PlaythroughBot(b, 0);
      bot.giveKeycards();
      bot.throughDoor(d.floor, d.x, d.y);
    }
  });

  for (let entry = 0; entry < b.entries.length; entry++) {
    for (let exit = 0; exit < b.exits.length; exit++) {
      const name = `${b.entries[entry]?.name} → keycards → vault → ${b.exits[exit]?.type}`;
      it(name, () => {
        const bot = new PlaythroughBot(b, entry);
        bot.takeKeycards();
        bot.crackVault();
        bot.escape(exit);
        expect(bot.log.at(-1)).toBe(`escape by the ${b.exits[exit]?.type}`);
      });
    }
  }
});
