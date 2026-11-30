import { describe, expect, it } from 'vitest';
import { GETAWAY_DAY } from '@one-job/shared';
import { EXITS_UNLOCK_DAY, Tile, createRun, validateBuilding, type Building } from '@one-job/sim';
import { serveBuilding } from '../weeks/served-building';
import { BUILDING_001 as B } from './weeks-helpers';

const serve = (unlockedFloors: number, getawayOpen = false) =>
  serveBuilding(B, { unlockedFloors, getawayOpen });

const stairs = (b: Building, floor: number, code: number) =>
  (b.floors[floor]?.tiles ?? []).flatMap((t, i) => (t === code ? [i] : []));

describe('serveBuilding', () => {
  it('agrees with the sim on when the getaway opens', () => {
    expect(GETAWAY_DAY).toBe(EXITS_UNLOCK_DAY);
  });

  it('stays a valid building the sim can run, for every day', () => {
    for (const n of [1, 2, 3]) {
      for (const getaway of [false, true]) {
        const b = serve(n, getaway);
        expect(validateBuilding(b)).toEqual([]);
        expect(b.floors).toHaveLength(B.floors.length);
        expect(b.unlockDay).toEqual(B.unlockDay);
        const run = createRun(b, { seed: 7, entry: 0, unlockedFloors: n, mode: 'dry' });
        expect(run.player.floor).toBe(0);
      }
    }
  });

  it('keeps the decor of open floors only, and the whole building when all is open', () => {
    expect((B.decor ?? []).length).toBeGreaterThan(0);
    expect(serve(1).decor?.every((d) => d.floor === 0)).toBe(true);
    expect(serve(3, true)).toEqual(B);
    const bare: Building = { ...B };
    delete bare.decor;
    expect('decor' in serveBuilding(bare, { unlockedFloors: 3, getawayOpen: true })).toBe(false);
  });

  it('seals locked floors: solid wall except the stairs landing from below', () => {
    const b = serve(1);
    expect(b.floors[0]).toBe(B.floors[0]);
    const landing = stairs(B, 0, Tile.StairsUp);
    expect(landing.length).toBeGreaterThan(0);
    expect(stairs(b, 1, Tile.StairsDown)).toEqual(landing);
    expect(b.floors[1]?.tiles.filter((t) => t !== Tile.Wall)).toHaveLength(landing.length);
    expect(b.floors[2]?.tiles.every((t) => t === Tile.Wall)).toBe(true);
    expect(b.floors[2]?.width).toBe(B.floors[2]?.width);

    const tue = serve(2);
    expect(tue.floors[1]).toBe(B.floors[1]);
    expect(stairs(tue, 2, Tile.StairsDown)).toEqual(stairs(B, 1, Tile.StairsUp));
  });

  it('drops everything on locked floors and hides a locked vault', () => {
    const b = serve(1, true);
    for (const list of [b.entries, b.guards, b.cameras, b.keycards, b.loot, b.exits]) {
      expect(list.every((item) => item.floor === 0)).toBe(true);
    }
    expect(b.policeSpawns.every((p) => p.floor === 0)).toBe(true);
    expect(b.guards).toHaveLength(B.guards.filter((g) => g.floor === 0).length);
    expect(b.loot.some((l) => l.inVault)).toBe(false);
    expect(b.vault).toEqual({ floor: B.vault.floor, doorX: 0, doorY: 0, code: [0, 0, 0] });
    expect(JSON.stringify(b)).not.toContain(JSON.stringify(B.vault.code));

    const wed = serve(3);
    expect(wed.vault).toEqual(B.vault);
    expect(wed.loot).toEqual(B.loot);
    expect(wed.guards).toEqual(B.guards);
  });

  it('keeps entry indices for ground-floor entries', () => {
    expect(serve(1).entries).toEqual(B.entries.filter((e) => e.floor === 0));
    expect(B.entries.every((e) => e.floor === 0)).toBe(true);
  });

  it('serves exits only once the getaway is open, and only on open floors', () => {
    expect(serve(3, false).exits).toEqual([]);
    expect(serve(3, true).exits).toEqual(B.exits);
    expect(serve(1, true).exits).toEqual(B.exits.filter((e) => e.floor === 0));
  });

  it('never mutates the stored building', () => {
    const before = structuredClone(B);
    serve(1);
    serve(2, true);
    expect(B).toEqual(before);
  });

  it('rejects an impossible floor count', () => {
    expect(() => serve(0)).toThrow(RangeError);
    expect(() => serve(4)).toThrow(RangeError);
    expect(() => serve(1.5)).toThrow(RangeError);
  });
});
