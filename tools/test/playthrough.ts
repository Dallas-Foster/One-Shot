// A playthrough bot for building tests: drives the real sim (player circle, collisions, interact
// reach, doors, stairs) with guards and cameras removed, so it checks the layout, not stealth.
// It takes every keycard it can reach, opens every door on its way, cracks the vault, bags a vault
// item and escapes. Any furniture it cannot squeeze past or door it cannot open throws, naming
// the tile.
import { createRun, tileCentre } from '../../packages/sim/src/run';
import { packInput } from '../../packages/sim/src/inputs';
import { step } from '../../packages/sim/src/step';
import { atVaultDoor, lockArc, lockHalfArc, lockHit } from '../../packages/sim/src/vault';
import {
  Dir,
  RunStatus,
  Tile,
  type Building,
  type KeycardColor,
  type RunState,
} from '../../packages/sim/src/types';

type Node = { floor: number; x: number; y: number };
const key = (n: Node): string => `${n.floor}:${n.x}:${n.y}`;
const DIRS: readonly [number, number, number][] = [
  [0, -1, Dir.N],
  [1, 0, Dir.E],
  [0, 1, Dir.S],
  [-1, 0, Dir.W],
];

const input = (dir: number, interact = false): number =>
  packInput({ dir, sneak: false, run: false, interact, gadget: 0, targetX: 0, targetY: 0 });

export class PlaythroughBot {
  readonly s: RunState;
  readonly log: string[] = [];

  constructor(b: Building, entry: number) {
    const bare: Building = { ...b, guards: [], cameras: [] };
    this.s = createRun(bare, { seed: 3, entry, unlockedFloors: b.floors.length, mode: 'dry' });
  }

  private tile(n: Node): number {
    const f = this.s.building.floors[n.floor];
    if (f === undefined || n.x < 0 || n.y < 0 || n.x >= f.width || n.y >= f.height) {
      return Tile.Wall;
    }
    return this.s.tiles[n.floor]?.[n.y * f.width + n.x] ?? Tile.Wall;
  }

  private held(): Set<KeycardColor> {
    const k = this.s.player.keycards;
    const out = new Set<KeycardColor>();
    if (k.red) out.add('red');
    if (k.blue) out.add('blue');
    return out;
  }

  /** Can the bot stand on / walk through this tile now (doors it can open count). */
  private passable(n: Node): boolean {
    const t = this.tile(n);
    const v = this.s.building.vault;
    switch (t) {
      case Tile.Floor:
      case Tile.OpenDoor:
      case Tile.Door:
      case Tile.StairsUp:
      case Tile.StairsDown:
        return true;
      case Tile.RedDoor:
        return this.held().has('red');
      case Tile.BlueDoor:
        return this.held().has('blue');
      case Tile.VaultWall:
        return this.s.vault.open && n.floor === v.floor && n.x === v.doorX && n.y === v.doorY;
      default:
        return false;
    }
  }

  /** Shortest tile path from the player to any goal tile (stairs move between floors). */
  private path(goal: (n: Node) => boolean): Node[] | null {
    const p = this.s.player;
    const start = { floor: p.floor, x: Math.trunc(p.x / 1000), y: Math.trunc(p.y / 1000) };
    const prev = new Map<string, Node | null>([[key(start), null]]);
    const queue: Node[] = [start];
    for (let head = 0; head < queue.length; head++) {
      const n = queue[head] as Node;
      if (goal(n)) {
        const out: Node[] = [];
        for (let c: Node | null = n; c !== null; c = prev.get(key(c)) ?? null) out.unshift(c);
        return out;
      }
      const next: Node[] = [];
      const t = this.tile(n);
      const arrivedByStairs = prev.get(key(n))?.floor !== n.floor && prev.get(key(n)) !== null;
      // Walking onto stairs moves you; only the far landing leads on.
      if (t === Tile.StairsUp && !arrivedByStairs && n !== start)
        next.push({ ...n, floor: n.floor + 1 });
      else if (t === Tile.StairsDown && !arrivedByStairs && n !== start)
        next.push({ ...n, floor: n.floor - 1 });
      else for (const [dx, dy] of DIRS) next.push({ floor: n.floor, x: n.x + dx, y: n.y + dy });
      for (const m of next) {
        if (prev.has(key(m)) || !this.passable(m)) continue;
        prev.set(key(m), n);
        queue.push(m);
      }
    }
    return null;
  }

  private tick(dir: number, interact = false): void {
    if (this.s.status !== RunStatus.Running) throw new Error(`run ended at tick ${this.s.tick}`);
    step(this.s, input(dir, interact));
  }

  /** Step from the current tile centre to the adjacent tile `to` (opening a door there first). */
  private stepTo(to: Node): void {
    const p = this.s.player;
    const from = { floor: p.floor, x: Math.trunc(p.x / 1000), y: Math.trunc(p.y / 1000) };
    const t = this.tile(to);
    const toward = DIRS.find(([dx, dy]) => from.x + dx === to.x && from.y + dy === to.y)?.[2];
    if (t === Tile.Door || t === Tile.RedDoor || t === Tile.BlueDoor) {
      // Lean into the door like a player does: it is solid, so this closes the gap to reach.
      for (let i = 0; i < 90 && this.tile(to) !== Tile.OpenDoor; i++) {
        this.tick(toward ?? Dir.None, true);
      }
      this.tick(Dir.None);
      if (this.tile(to) !== Tile.OpenDoor) {
        throw new Error(`cannot open the door at ${key(to)} from ${key(from)}`);
      }
    }
    const dir = DIRS.find(([dx, dy]) => from.x + dx === to.x && from.y + dy === to.y)?.[2];
    if (dir === undefined) throw new Error(`not adjacent: ${key(from)} → ${key(to)}`);
    for (let i = 0; i < 120; i++) {
      const dx = tileCentre(to.x) - p.x;
      const dy = tileCentre(to.y) - p.y;
      if (p.floor !== from.floor) return; // took the stairs
      if (Math.abs(dx) < 50 && Math.abs(dy) < 50) return;
      // Head for the target, correcting drift on the other axis.
      const d = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? Dir.E : Dir.W) : dy > 0 ? Dir.S : Dir.N;
      this.tick(d);
    }
    throw new Error(`stuck stepping ${key(from)} → ${key(to)} (blocked by furniture?)`);
  }

  /** Walk a path, following stairs. */
  private walk(path: Node[]): void {
    for (let i = 1; i < path.length; i++) {
      const to = path[i] as Node;
      if (to.floor !== this.s.player.floor) {
        if (this.s.player.floor !== to.floor) {
          throw new Error(`stairs at ${key(path[i - 1] as Node)} did not move the player`);
        }
        continue;
      }
      if (to.floor !== (path[i - 1] as Node).floor) continue; // just arrived by stairs
      this.stepTo(to);
    }
  }

  go(what: string, goal: (n: Node) => boolean): void {
    const path = this.path(goal);
    if (path === null) {
      const k = [...this.held()].join('+') || 'no keycards';
      throw new Error(`no way to ${what} holding ${k}`);
    }
    this.walk(path);
    this.log.push(what);
  }

  hold(what: string, done: () => boolean): void {
    for (let i = 0; i < 120 && !done(); i++) this.tick(Dir.None, true);
    this.tick(Dir.None);
    if (!done()) throw new Error(`could not ${what}`);
  }

  /** Take every keycard, in whatever order they can be reached. */
  takeKeycards(): void {
    const b = this.s.building;
    for (let round = 0; round < b.keycards.length; round++) {
      const i = b.keycards.findIndex(
        (k, j) =>
          this.s.keycardTaken[j] !== true &&
          this.path((n) => n.floor === k.floor && n.x === k.x && n.y === k.y) !== null,
      );
      if (i < 0) break;
      const k = b.keycards[i];
      if (k === undefined) break;
      this.go(
        `reach the ${k.color} keycard`,
        (n) => n.floor === k.floor && n.x === k.x && n.y === k.y,
      );
      this.hold(`pick up the ${k.color} keycard`, () => this.s.keycardTaken[i] === true);
    }
    const missing = b.keycards
      .filter((_, j) => this.s.keycardTaken[j] !== true)
      .map((k) => k.color);
    if (missing.length > 0) throw new Error(`cannot reach the ${missing.join(' and ')} keycard`);
  }

  /** Walk to the vault door, crack the three rings, bag one vault item. */
  crackVault(): void {
    const v = this.s.building.vault;
    this.go('reach the vault door', (n) => {
      if (n.floor !== v.floor) return false;
      return Math.abs(n.x - v.doorX) + Math.abs(n.y - v.doorY) === 1;
    });
    if (!atVaultDoor(this.s)) throw new Error('at the vault door tile but out of reach');
    for (let i = 0; i < 1200 && !this.s.vault.open; i++) {
      const st = this.s.vault.stage;
      const hit = lockHit(this.s.vault.ring, lockArc(v.code, st), lockHalfArc(st));
      this.tick(Dir.None, hit && this.s.player.interact.kind === 0);
    }
    if (!this.s.vault.open) throw new Error('could not crack the vault');
    this.log.push('crack the vault');
    const b = this.s.building;
    const i = b.loot.findIndex((l) => l.inVault);
    const l = b.loot[i];
    if (l === undefined) throw new Error('no vault loot');
    this.go('reach the vault loot', (n) => n.floor === l.floor && n.x === l.x && n.y === l.y);
    this.hold('bag the vault loot', () => this.s.lootTaken[i] === true);
  }

  /** Give the bot both keycards (to test doors without running the keycard hunt first). */
  giveKeycards(): void {
    this.s.player.keycards.red = true;
    this.s.player.keycards.blue = true;
  }

  /**
   * Walk up to a door from one side, open it and walk through to the other side, then back.
   * Throws if either side cannot be reached or stood on.
   */
  throughDoor(floor: number, x: number, y: number): void {
    const f = this.s.building.floors[floor];
    if (f === undefined) throw new Error(`no floor ${floor}`);
    const door = { floor, x, y };
    const ns = [
      { ...door, y: y - 1 },
      { ...door, y: y + 1 },
    ];
    const ew = [
      { ...door, x: x - 1 },
      { ...door, x: x + 1 },
    ];
    const open = (n: Node): boolean => {
      const t = this.tile(n);
      return t === Tile.Floor || t === Tile.StairsUp || t === Tile.StairsDown;
    };
    const sides = ns.every(open) ? ns : ew.every(open) ? ew : null;
    if (sides === null) throw new Error(`door ${key(door)} has no clear floor on both sides`);
    const [a, b] = sides as [Node, Node];
    const near = this.path((n) => key(n) === key(a) || key(n) === key(b));
    if (near === null) throw new Error(`cannot reach door ${key(door)}`);
    this.walk(near);
    const here = near.at(-1) as Node;
    const far = key(here) === key(a) ? b : a;
    this.stepTo(door);
    this.stepTo(far);
    this.stepTo(door);
    this.stepTo(here);
  }

  escape(exit: number): void {
    const x = this.s.building.exits[exit];
    if (x === undefined) throw new Error(`no exit ${exit}`);
    const path = this.path((n) => n.floor === x.floor && n.x === x.x && n.y === x.y);
    if (path === null) throw new Error(`no way to the ${x.type}`);
    try {
      this.walk(path);
    } catch (e) {
      if (this.s.status !== RunStatus.Escaped) throw e;
    }
    if (this.s.status !== RunStatus.Escaped) throw new Error(`did not escape by the ${x.type}`);
    this.log.push(`escape by the ${x.type}`);
  }
}
