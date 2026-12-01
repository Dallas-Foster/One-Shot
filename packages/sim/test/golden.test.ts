// Golden runs (docs/spec-sim.md, Tests that must exist): three recorded runs of the tiny building
// with fixed expected score, ticks, clean, caught, splits and final hash.
//
// If a sim change alters any of these, the change must bump Building.version or the sim version
// and the fixtures must be re-recorded on purpose. Never edit the expected values to make this
// test pass (CLAUDE.md hard rule 2).
import { describe, expect, it } from 'vitest';
import { replay, type ReplayResult } from '../src/replay';
import type { CreateOpts } from '../src/types';
import golden from './fixtures/golden-runs.json';
import { tinyBuilding } from './helpers';

type GoldenRun = {
  name: string;
  description: string;
  opts: CreateOpts;
  inputs: string;
  expected: ReplayResult;
};

const runs = golden.runs as GoldenRun[];

describe('golden runs', () => {
  it('were recorded against this version of the tiny building', () => {
    expect(tinyBuilding().version).toBe(golden.buildingVersion);
    expect(runs.map((r) => r.name)).toEqual(['clean-escape', 'lock-heist', 'drill-caught']);
  });

  it.each(runs)('$name replays to its recorded result', (run) => {
    expect(replay(tinyBuilding(), run.opts, run.inputs)).toEqual(run.expected);
  });

  it('cover a clean escape, the lock, the drill, the police and a catch', () => {
    const [clean, dial, drill] = runs.map((r) => r.expected);
    expect(clean).toMatchObject({ score: 593_450, clean: true, caught: false }); // $250K × 1.2 × speed
    expect(dial).toMatchObject({ score: 1_414_720, clean: true, caught: false }); // $600K × 1.2 × speed
    expect(dial?.splits.vaultOpen).not.toBeNull();
    expect(drill).toMatchObject({ score: 150_000, clean: false, caught: true }); // 25% of $600K, ×1.00 when caught
    expect(drill?.splits.lossReason).toBe('caught');
  });
});
