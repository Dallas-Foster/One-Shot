import { describe, expect, it } from 'vitest';
import { fnv1aBytes, hash } from '../src/hash';
import { createRun } from '../src/run';
import type { CreateOpts, RunState } from '../src/types';
import { tinyBuilding } from './helpers';

const opts: CreateOpts = { seed: 11, entry: 0, unlockedFloors: 2, mode: 'ranked' };

type Path = (string | number)[];
type Node = Record<string | number, unknown>;

function clone(s: RunState): RunState {
  return JSON.parse(JSON.stringify(s)) as RunState;
}

/** A run with one element in every array, so array elements are reachable by the walk below. */
function populated(): RunState {
  const s = createRun(tinyBuilding(), opts);
  s.player.carried.push(0);
  s.guards[0]?.path.push(13);
  s.smoke.push({ floor: 0, x: 2, y: 3, ticks: 40 });
  s.decoys.push({ floor: 0, x: 4, y: 5, ticks: 90 });
  s.police.units.push({ floor: 0, x: 8500, y: 1500, facing: 90, path: [20], pathIndex: 0 });
  return s;
}

/** Every leaf (number, boolean, string, null) and every array, outside the building. */
function walk(v: unknown, path: Path, leaves: Path[], arrays: Path[]): void {
  if (Array.isArray(v)) {
    arrays.push(path);
    v.forEach((x, i) => walk(x, [...path, i], leaves, arrays));
  } else if (v !== null && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if (path.length === 0 && k === 'building') continue;
      walk(x, [...path, k], leaves, arrays);
    }
  } else {
    leaves.push(path);
  }
}

function parentOf(s: RunState, path: Path): { parent: Node; key: string | number } {
  let node = s as unknown as Node;
  for (const k of path.slice(0, -1)) node = node[k] as Node;
  const key = path[path.length - 1];
  if (key === undefined) throw new Error('empty path');
  return { parent: node, key };
}

function mutateLeaf(s: RunState, path: Path): void {
  const { parent, key } = parentOf(s, path);
  const v = parent[key];
  if (typeof v === 'number') parent[key] = v + 1;
  else if (typeof v === 'boolean') parent[key] = !v;
  else if (typeof v === 'string') parent[key] = v === 'dry' ? 'ranked' : 'dry';
  else if (v === null) parent[key] = path.join('.') === 'splits.lossReason' ? 'caught' : 7;
  else throw new Error(`unexpected leaf at ${path.join('.')}`);
}

describe('fnv1aBytes', () => {
  it('matches the FNV-1a 32 reference vectors', () => {
    const bytes = (t: string): number[] => [...t].map((c) => c.charCodeAt(0));
    expect(fnv1aBytes([])).toBe(0x811c9dc5);
    expect(fnv1aBytes(bytes('a'))).toBe(0xe40c292c);
    expect(fnv1aBytes(bytes('foobar'))).toBe(0xbf9cf968);
  });
});

describe('hash', () => {
  it('is an unsigned 32-bit integer and equal for equal states', () => {
    const a = createRun(tinyBuilding(), opts);
    const b = createRun(tinyBuilding(), opts);
    expect(hash(a)).toBe(hash(b));
    expect(hash(a)).toBe(hash(clone(a)));
    expect(Number.isInteger(hash(a))).toBe(true);
    expect(hash(a)).toBeGreaterThanOrEqual(0);
    expect(hash(a)).toBeLessThanOrEqual(0xffff_ffff);
  });

  it('changes when any state leaf changes', () => {
    const base = populated();
    const h0 = hash(base);
    const leaves: Path[] = [];
    walk(base, [], leaves, []);
    expect(leaves.length).toBeGreaterThan(250); // tiles alone are 192
    const missed: string[] = [];
    for (const path of leaves) {
      const s = clone(base);
      mutateLeaf(s, path);
      if (hash(s) === h0) missed.push(path.join('.'));
    }
    expect(missed).toEqual([]);
  });

  it('changes when any array grows', () => {
    const base = populated();
    const h0 = hash(base);
    const arrays: Path[] = [];
    walk(base, [], [], arrays);
    const missed: string[] = [];
    for (const path of arrays) {
      const s = clone(base);
      const { parent, key } = parentOf(s, [...path, 0]);
      const arr = parent as unknown as unknown[];
      arr.push(JSON.parse(JSON.stringify(arr[arr.length - 1] ?? 0)));
      if (hash(s) === h0) missed.push(`${path.join('.')} (key ${key})`);
    }
    expect(missed).toEqual([]);
  });

  it('covers the building by id and version', () => {
    const s = createRun(tinyBuilding(), opts);
    const h0 = hash(s);
    const renamed = { ...s, building: { ...s.building, id: 'tiny2' } };
    const bumped = { ...s, building: { ...s.building, version: 2 } };
    expect(hash(renamed)).not.toBe(h0);
    expect(hash(bumped)).not.toBe(h0);
  });

  it('distinguishes moving a value between neighbouring fields', () => {
    const a = createRun(tinyBuilding(), opts);
    const b = clone(a);
    a.player.x += 1;
    b.player.y += 1;
    expect(hash(a)).not.toBe(hash(b));
  });

  it('throws on a non-integer or out-of-range state value', () => {
    const s = createRun(tinyBuilding(), opts);
    s.player.x = 0.5;
    expect(() => hash(s)).toThrow(/not a 32-bit integer/);
    s.player.x = 2 ** 32;
    expect(() => hash(s)).toThrow(/not a 32-bit integer/);
    s.player.x = Number.NaN;
    expect(() => hash(s)).toThrow(/not a 32-bit integer/);
  });
});
