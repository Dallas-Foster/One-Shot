// hash: 32-bit FNV-1a over every RunState field in a fixed order (docs/spec-sim.md, rule 5).
// Each value is fed as a 32-bit little-endian word: integers as int32/uint32 bits, booleans as
// 0/1, nullable numbers as a presence word then the value, strings and arrays as their length
// then their elements. Fields go in RunState declaration order. A field added to RunState must be
// added here too; hash.test.ts fails if a state leaf does not affect the hash.
import type { RunState, TimedTileEffect } from './types';

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const INT32_MIN = -0x8000_0000;
const UINT32_MAX = 0xffff_ffff;

/** FNV-1a 32 of a byte list (exported for the reference test vectors). */
export function fnv1aBytes(bytes: readonly number[]): number {
  const f = new Fnv();
  for (const b of bytes) f.byte(b);
  return f.h >>> 0;
}

class Fnv {
  h = FNV_OFFSET;

  byte(b: number): void {
    this.h = Math.imul(this.h ^ (b & 0xff), FNV_PRIME);
  }

  /** One integer as 4 little-endian bytes. Throws on anything that is not a 32-bit integer. */
  int(n: number): void {
    if (!Number.isInteger(n) || n < INT32_MIN || n > UINT32_MAX) {
      throw new Error(`hash: state value ${n} is not a 32-bit integer`);
    }
    this.byte(n);
    this.byte(n >>> 8);
    this.byte(n >>> 16);
    this.byte(n >>> 24);
  }

  bool(v: boolean): void {
    this.int(v ? 1 : 0);
  }

  maybe(n: number | null): void {
    if (n === null) {
      this.int(0);
    } else {
      this.int(1);
      this.int(n);
    }
  }

  str(s: string | null): void {
    if (s === null) {
      this.int(-1);
      return;
    }
    this.int(s.length);
    for (let i = 0; i < s.length; i++) this.int(s.charCodeAt(i));
  }

  ints(a: readonly number[]): void {
    this.int(a.length);
    for (const n of a) this.int(n);
  }

  bools(a: readonly boolean[]): void {
    this.int(a.length);
    for (const v of a) this.bool(v);
  }

  effects(a: readonly TimedTileEffect[]): void {
    this.int(a.length);
    for (const e of a) {
      this.int(e.floor);
      this.int(e.x);
      this.int(e.y);
      this.int(e.ticks);
    }
  }
}

export function hash(s: RunState): number {
  const f = new Fnv();

  // building: covered by id and version (the sim never mutates it).
  f.str(s.building.id);
  f.int(s.building.version);

  f.int(s.opts.seed);
  f.int(s.opts.entry);
  f.int(s.opts.unlockedFloors);
  f.str(s.opts.mode);

  f.int(s.tick);
  f.int(s.rng.state);
  f.int(s.status);

  f.int(s.tiles.length);
  for (const floor of s.tiles) f.ints(floor);

  const p = s.player;
  f.int(p.floor);
  f.int(p.x);
  f.int(p.y);
  f.int(p.facing);
  f.int(p.gait);
  f.int(p.noiseTicks);
  f.ints(p.carried);
  f.int(p.carryHalfUnits);
  f.int(p.carriedValue);
  f.bool(p.keycards.red);
  f.bool(p.keycards.blue);
  f.ints(p.charges);
  f.int(p.interact.kind);
  f.int(p.interact.index);
  f.int(p.interact.ticks);

  f.int(s.guards.length);
  for (const g of s.guards) {
    f.int(g.floor);
    f.int(g.x);
    f.int(g.y);
    f.int(g.facing);
    f.int(g.mode);
    f.int(g.suspicion);
    f.int(g.patrolIndex);
    f.ints(g.path);
    f.int(g.pathIndex);
    f.int(g.timer);
    f.int(g.targetX);
    f.int(g.targetY);
    f.bool(g.alertHeatAdded);
  }

  f.int(s.cameras.length);
  for (const c of s.cameras) {
    f.int(c.angle);
    f.int(c.spotTicks);
    f.int(c.disabledTicks);
  }

  f.bools(s.keycardTaken);
  f.bools(s.lootTaken);
  f.effects(s.smoke);
  f.effects(s.decoys);

  const v = s.vault;
  f.bool(v.reached);
  f.bool(v.open);
  f.int(v.stage);
  f.int(v.dial);
  f.int(v.dialDir);
  f.int(v.dialTicks);
  f.int(v.lockoutTicks);
  f.int(v.drillTicks);

  f.int(s.heat);
  f.int(s.heatTicks);
  f.bool(s.clean);

  f.int(s.police.clock);
  f.bool(s.police.spawned);
  f.int(s.police.units.length);
  for (const u of s.police.units) {
    f.int(u.floor);
    f.int(u.x);
    f.int(u.y);
    f.int(u.facing);
    f.ints(u.path);
    f.int(u.pathIndex);
  }

  const sp = s.splits;
  f.maybe(sp.vaultReached);
  f.maybe(sp.vaultOpen);
  f.maybe(sp.lastLoot);
  f.maybe(sp.end);
  f.int(sp.leftInVault);
  f.str(sp.lossReason);

  return f.h >>> 0;
}
