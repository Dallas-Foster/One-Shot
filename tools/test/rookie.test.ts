// Rookie job (T13): the committed JSON matches its Tiled map, has the tutorial's shape, and a
// scripted player can finish it cleanly inside the 60-second target.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SUB, TICK_HZ } from '../../packages/sim/src/constants';
import { packInput } from '../../packages/sim/src/inputs';
import { createRun, tileCentre } from '../../packages/sim/src/run';
import { step } from '../../packages/sim/src/step';
import { lockArc, lockHalfArc, lockHit } from '../../packages/sim/src/vault';
import { Dir, RunStatus, Tile, type Building, type RunState } from '../../packages/sim/src/types';
import { checkBuilding } from '../tiled/validate';
import { BUILDINGS_DIR, TILED_DIR, buildMap } from '../tiled-to-building';

const JSON_PATH = join(BUILDINGS_DIR, 'rookie.json');
const committed = (): Building => JSON.parse(readFileSync(JSON_PATH, 'utf8')) as Building;

type Move = { dir: number; sneak?: boolean; interact?: boolean };
const input = (m: Move): number =>
  packInput({
    dir: m.dir,
    sneak: m.sneak ?? false,
    run: false,
    interact: m.interact ?? false,
    gadget: 0,
    targetX: 0,
    targetY: 0,
  });

/** A test bot: reads the state like a player reads the screen, and only ever sends inputs. */
class Bot {
  constructor(readonly s: RunState) {}
  tick(m: Move): void {
    if (this.s.status !== RunStatus.Running) throw new Error(`run ended at tick ${this.s.tick}`);
    step(this.s, input(m));
  }
  /**
   * Walk in straight lines (x first, then y) to near the centre of a tile. Carrying loot makes
   * steps uneven (92 units), so arriving means within ARRIVE units on each axis.
   */
  walkTo(tx: number, ty: number, sneak = false): void {
    const ARRIVE = 50; // under the sneak step (exact landings), over half the 92-unit carry step
    for (let n = 0; n < 3000; n++) {
      const dx = tileCentre(tx) - this.s.player.x;
      const dy = tileCentre(ty) - this.s.player.y;
      const offX = Math.abs(dx) >= ARRIVE;
      if (!offX && Math.abs(dy) < ARRIVE) return;
      const dir = offX ? (dx > 0 ? Dir.E : Dir.W) : dy > 0 ? Dir.S : Dir.N;
      this.tick({ dir, sneak });
      if (this.s.status !== RunStatus.Running) return;
    }
    throw new Error(`stuck walking to (${tx}, ${ty})`);
  }
  /** Hold interact until done() or the limit runs out. */
  hold(done: () => boolean, limit = 120): void {
    for (let t = 0; t < limit && !done(); t++) this.tick({ dir: Dir.None, interact: true });
    if (!done()) throw new Error('hold never finished');
    this.tick({ dir: Dir.None });
  }
  wait(until: () => boolean, limit = 900): void {
    for (let t = 0; t < limit && !until(); t++) this.tick({ dir: Dir.None });
    if (!until()) throw new Error('waited too long');
  }
}

describe('rookie job', () => {
  it('is up to date with its Tiled map (run pnpm build:content if not)', () => {
    const result = buildMap(join(TILED_DIR, 'rookie.tmj'));
    expect(result.errors).toEqual([]);
    expect(readFileSync(JSON_PATH, 'utf8').replace(/\r\n/g, '\n')).toBe(result.json);
  });

  it('is one small floor with one guard, one door, the lock and one bag', () => {
    const b = committed();
    expect(b.id).toBe('rookie');
    expect(b.floors).toHaveLength(1);
    const f = b.floors[0];
    expect((f?.width ?? 0) * (f?.height ?? 0)).toBeLessThanOrEqual(400);
    expect(b.guards).toHaveLength(1);
    expect(b.cameras).toHaveLength(0);
    expect(f?.tiles.filter((t) => t === Tile.Door)).toHaveLength(1);
    expect(b.loot).toEqual([expect.objectContaining({ inVault: true })]);
    expect(b.entries).toHaveLength(1);
    expect(b.exits).toHaveLength(1);
    expect(checkBuilding(b)).toEqual([]);
  });

  it('can be finished cleanly in under 60 seconds: door, sneak past the guard, lock, bag, exit', () => {
    const b = committed();
    const s = createRun(b, { seed: 1, entry: 0, unlockedFloors: 1, mode: 'rookie' });
    const bot = new Bot(s);
    const door = b.floors[0]?.tiles.indexOf(Tile.Door) ?? -1;
    const width = b.floors[0]?.width ?? 1;
    const doorX = door % width;
    const doorY = Math.trunc(door / width);
    const v = b.vault;

    bot.walkTo(doorX - 1, doorY);
    bot.hold(() => s.tiles[0]?.[door] === Tile.OpenDoor);
    // Cross the guard's beat once the guard's back is turned: heading south, past the doorway row.
    const guard = s.guards[0];
    if (guard === undefined) throw new Error('no guard');
    bot.wait(() => guard.facing === 90 && guard.y > (doorY + 1) * SUB);
    bot.walkTo(v.doorX, v.doorY - 1, true); // the vault door faces north
    expect(s.vault.reached).toBe(true);

    // The lock: tap interact as each ring's green arc passes the marker.
    for (let k = 0; k < 600 && !s.vault.open; k++) {
      const stage = s.vault.stage;
      bot.tick({
        dir: Dir.None,
        interact: lockHit(s.vault.ring, lockArc(v.code, stage), lockHalfArc(stage)),
      });
    }
    expect(s.vault.open).toBe(true);

    bot.walkTo(v.doorX, v.doorY + 1);
    bot.hold(() => s.lootTaken[0] === true);
    const exit = b.exits[0];
    if (exit === undefined) throw new Error('no exit');
    bot.walkTo(v.doorX, exit.y);
    bot.walkTo(exit.x, exit.y);

    expect(s.status).toBe(RunStatus.Escaped);
    expect(s.clean).toBe(true);
    expect(s.player.carriedValue).toBeGreaterThan(0);
    expect(s.tick).toBeLessThan(60 * TICK_HZ);
  });
});
