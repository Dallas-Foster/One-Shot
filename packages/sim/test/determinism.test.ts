// Determinism harness (docs/spec-sim.md, Tests that must exist): 1,000 seeded random input
// sequences of 300–3,000 ticks on the tiny building. The live run and its replay from the
// encoded inputs must hash equal every 100 ticks and at the end.
import { describe, expect, it } from 'vitest';
import { hash } from '../src/hash';
import { encodeInputs, packInput } from '../src/inputs';
import { replay } from '../src/replay';
import { createRng, nextInt, type Rng } from '../src/rng';
import { createRun } from '../src/run';
import { step } from '../src/step';
import { getView } from '../src/view';
import { RunStatus, type CreateOpts, type RunMode } from '../src/types';
import { tinyBuilding } from './helpers';

const RUNS = 1000;
const MIN_TICKS = 300;
const MAX_RUN_TICKS = 3000;
const CHECK_EVERY = 100;
const MODES: RunMode[] = ['rookie', 'dry', 'ranked'];

/** A random valid input. Mostly movement, sometimes interact and gadget bits with a target. */
function randomInput(rng: Rng): number {
  const gadget = nextInt(rng, 8) === 0 ? 1 + nextInt(rng, 4) : 0;
  return packInput({
    dir: nextInt(rng, 9),
    sneak: nextInt(rng, 5) === 0,
    run: nextInt(rng, 3) === 0,
    interact: nextInt(rng, 6) === 0,
    gadget,
    targetX: gadget === 0 ? 0 : nextInt(rng, 256),
    targetY: gadget === 0 ? 0 : nextInt(rng, 256),
  });
}

/** Inputs held for 1–60 ticks, like keys, so the player crosses rooms and takes stairs. */
function randomInputs(rng: Rng, length: number): number[] {
  const inputs: number[] = [];
  while (inputs.length < length) {
    const input = randomInput(rng);
    const holdTicks = 1 + nextInt(rng, 60);
    for (let k = 0; k < holdTicks && inputs.length < length; k++) inputs.push(input);
  }
  return inputs;
}

describe('determinism', () => {
  it(`replay matches the live run every ${CHECK_EVERY} ticks over ${RUNS} random runs`, () => {
    // No exits here: the tiny building's van is a few tiles from the entry, so random runs would
    // mostly escape early. The other tests below keep the exits.
    const b = tinyBuilding();
    b.exits = [];
    let floorChanges = 0;
    let interactions = 0;
    let totalTicks = 0;
    let caughtRuns = 0;

    for (let run = 0; run < RUNS; run++) {
      const rng = createRng(0x5eed_0000 + run);
      const opts: CreateOpts = {
        seed: nextInt(rng, 0xffff_ffff),
        entry: nextInt(rng, b.entries.length),
        unlockedFloors: 1 + nextInt(rng, b.floors.length),
        mode: MODES[nextInt(rng, MODES.length)] ?? 'dry',
      };
      const length = MIN_TICKS + nextInt(rng, MAX_RUN_TICKS - MIN_TICKS + 1);
      const inputs = randomInputs(rng, length);

      const live = createRun(b, opts);
      const liveHashes: number[] = [];
      let floor = live.player.floor;
      for (const input of inputs) {
        if (live.status !== RunStatus.Running) break; // like replay: inputs after the end are ignored
        for (const e of step(live, input)) {
          if (e.type === 'door-open' || e.type === 'keycard' || e.type === 'loot') interactions++;
        }
        if (live.tick % CHECK_EVERY === 0) liveHashes.push(hash(live));
        if (live.player.floor !== floor) {
          floorChanges++;
          floor = live.player.floor;
        }
      }

      const replayHashes: number[] = [];
      const r = replay(b, opts, encodeInputs(inputs), (s) => {
        if (s.tick % CHECK_EVERY === 0) replayHashes.push(hash(s));
      });

      // Plain comparisons in the loop keep 1,000 runs fast; expect() only on a mismatch.
      const same =
        r.finalHash === hash(live) &&
        r.ticks === live.tick &&
        replayHashes.length === liveHashes.length &&
        replayHashes.every((h, i) => h === liveHashes[i]);
      if (!same) {
        expect({ run, opts, hashes: replayHashes, final: r.finalHash }).toEqual({
          run,
          opts,
          hashes: liveHashes,
          final: hash(live),
        });
      }
      // Guards can catch a random run early (T06); with no exits it never escapes. Otherwise it runs to the end of its inputs.
      if (live.status === RunStatus.Running) expect(live.tick).toBe(length);
      else caughtRuns++;
      expect(r.ticks).toBe(live.tick);
      expect(liveHashes).toHaveLength(Math.trunc(live.tick / CHECK_EVERY));
      totalTicks += live.tick;
    }

    // The harness is only meaningful if the runs actually go places.
    expect(floorChanges).toBeGreaterThan(100);
    expect(interactions).toBeGreaterThan(100);
    expect(totalTicks).toBeGreaterThan(RUNS * MIN_TICKS);
    // Since T07 doors open, so runs from the front entry can reach the guard's room too: about 60%
    // of runs end caught. The cap only checks that most runs are not cut short at once.
    expect(caughtRuns).toBeLessThan((RUNS * 3) / 4);
  }, 120_000);

  it('the live and replayed final views are identical', () => {
    const b = tinyBuilding();
    const rng = createRng(2024);
    for (let run = 0; run < 20; run++) {
      const opts: CreateOpts = { seed: run, entry: run % 2, unlockedFloors: 2, mode: 'ranked' };
      const inputs = randomInputs(rng, 500 + nextInt(rng, 1000));
      const live = createRun(b, opts);
      for (const input of inputs) step(live, input);
      let replayed: ReturnType<typeof getView> | null = null;
      replay(b, opts, encodeInputs(inputs), (s) => {
        replayed = getView(s);
      });
      expect(replayed).toEqual(getView(live));
    }
  });

  it('different inputs give different hashes', () => {
    const b = tinyBuilding();
    const opts: CreateOpts = { seed: 1, entry: 0, unlockedFloors: 2, mode: 'dry' };
    const seen = new Set<number>();
    for (let run = 0; run < 50; run++) {
      const rng = createRng(run + 1);
      seen.add(replay(b, opts, encodeInputs(randomInputs(rng, 400))).finalHash);
    }
    expect(seen.size).toBeGreaterThan(45);
  });
});
