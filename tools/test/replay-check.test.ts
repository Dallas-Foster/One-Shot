import { describe, expect, it } from 'vitest';
import { judgeRanked } from '../../apps/server/src/runs/judge';
import golden from '../../packages/sim/test/fixtures/golden-runs.json';
import tiny from '../../packages/sim/test/fixtures/tiny-building.json';
import type { Building } from '../../packages/sim/src/types';
import { formatCheck, parseArgs, type CheckedRun } from '../replay-check';

const ID = '6f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f';
const dial = golden.runs[1] as (typeof golden.runs)[number];
const building = tiny as Building;

describe('replay-check arguments', () => {
  it('takes run ids or --rejected with an optional week', () => {
    expect(parseArgs([ID, ID.toUpperCase()])).toEqual({
      ids: [ID, ID],
      rejected: false,
      week: undefined,
    });
    expect(parseArgs(['--rejected', '--week', '3'])).toEqual({ ids: [], rejected: true, week: 3 });
  });

  it('refuses anything else', () => {
    expect(() => parseArgs([])).toThrow(/usage/);
    expect(() => parseArgs(['abc'])).toThrow(/not a run id/);
    expect(() => parseArgs(['--rejected', '--week', 'x'])).toThrow(/week number/);
    expect(() => parseArgs([ID, '--week', '2'])).toThrow(/goes with --rejected/);
  });
});

describe('replay-check report', () => {
  const run: CheckedRun = {
    id: ID,
    weekId: 1,
    building: 'tiny@1',
    seed: dial.opts.seed,
    entry: dial.opts.entry,
    status: 'rejected',
    lastTick: dial.expected.ticks,
    claim: { score: 1_414_721, ticks: dial.expected.ticks, hash: dial.expected.finalHash },
  };
  const replayed = { seed: run.seed, entry: run.entry, inputs: dial.inputs };

  it('shows the claim, the replay and why they differ', () => {
    const claim = run.claim ?? { score: 0, ticks: 0, hash: 0 };
    const text = formatCheck(run, judgeRanked(building, replayed, claim));
    expect(text).toBe(
      [
        `run ${ID}  week 1  tiny@1  seed 202  entry 1  status rejected  inputs 632 ticks`,
        `  claimed   score 1414721  ticks 632  hash ${dial.expected.finalHash}`,
        `  replayed  score 1414720  ticks 632  hash ${dial.expected.finalHash}  clean yes  caught no`,
        '  verdict   MISMATCH: score 1414720 ≠ claimed 1414721',
      ].join('\n'),
    );
  });

  it('says MATCH for an honest claim and copes with a failed replay', () => {
    const honest = { score: 1_414_720, ticks: 632, hash: dial.expected.finalHash };
    expect(formatCheck(run, judgeRanked(building, replayed, honest))).toMatch(/verdict {3}MATCH$/);
    const broken = formatCheck(
      { ...run, claim: null },
      judgeRanked(building, { ...replayed, inputs: '!!!!' }, honest),
    );
    expect(broken).toContain('claimed   (not finished)');
    expect(broken).toContain('replayed  (failed)');
  });
});
