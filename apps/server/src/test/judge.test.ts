// The pure re-simulation check behind validation, dry runs and tools/replay-check.ts.
import { describe, expect, it } from 'vitest';
import { decodeInputs, encodeInputs } from '@one-job/sim';
import { judge, judgeRanked, rankedBuilding, rankedOpts } from '../runs/judge';
import { mergeInputs } from '../runs/store';
import { GOLDEN, TINY, claimOf } from './ranked-helpers';

const runOf = (g: (typeof GOLDEN)['clean']) => ({
  seed: g.opts.seed,
  entry: g.opts.entry,
  inputs: g.inputs,
});

describe('judgeRanked', () => {
  it.each(Object.values(GOLDEN))('accepts the golden run $name with its recorded claim', (g) => {
    // The fixtures were recorded with exactly the options the server uses for a ranked shot.
    expect(rankedOpts(TINY, g.opts.seed, g.opts.entry)).toEqual(g.opts);
    const verdict = judgeRanked(TINY, runOf(g), claimOf(g));
    expect(verdict).toEqual({ ok: true, result: g.expected });
  });

  it('rejects a wrong score, ticks or hash and says which', () => {
    const g = GOLDEN.dial;
    const claim = claimOf(g);
    const bad = (c: typeof claim) => {
      const v = judgeRanked(TINY, runOf(g), c);
      return v.ok ? 'accepted' : v.reason;
    };
    expect(bad({ ...claim, score: claim.score + 1 })).toBe('score 1414720 ≠ claimed 1414721');
    expect(bad({ ...claim, ticks: 1 })).toBe('ticks 632 ≠ claimed 1');
    expect(bad({ ...claim, hash: 7 })).toBe(`hash ${claim.hash} ≠ claimed 7`);
  });

  it('rejects inputs that stop before the run ends, even with an honest claim of 0', () => {
    const inputs = encodeInputs(decodeInputs(GOLDEN.clean.inputs).slice(0, 100));
    const v = judgeRanked(
      TINY,
      { ...runOf(GOLDEN.clean), inputs },
      { score: 0, ticks: 100, hash: 0 },
    );
    expect(v.ok).toBe(false);
    expect(!v.ok && v.reason).toBe('run did not end (inputs stop at tick 100)');
  });

  it('rejects malformed inputs and impossible options without throwing', () => {
    const claim = claimOf(GOLDEN.clean);
    const garbage = judgeRanked(TINY, { ...runOf(GOLDEN.clean), inputs: '!!!!' }, claim);
    expect(!garbage.ok && garbage.reason).toMatch(/^replay failed: base64/);
    const noEntry = judgeRanked(TINY, { ...runOf(GOLDEN.clean), entry: 9 }, claim);
    expect(!noEntry.ok && noEntry.reason).toMatch(/^replay failed: entry 9/);
  });

  it('ignores the hash for claims without one (dry runs)', () => {
    const g = GOLDEN.clean;
    const v = judge(TINY, { ...g.opts, mode: 'dry' }, g.inputs, { score: 593_450, ticks: 393 });
    expect(v.ok).toBe(true);
  });
});

describe('rankedBuilding', () => {
  it('is the stored building with nothing sealed', () => {
    expect(rankedBuilding(TINY)).toEqual(TINY);
  });
});

describe('mergeInputs', () => {
  it('appends decoded chunks into one encoding', () => {
    const all = decodeInputs(GOLDEN.dial.inputs);
    let stored = '';
    for (let i = 0; i < all.length; i += 60) stored = mergeInputs(stored, all.slice(i, i + 60));
    expect(stored).toBe(GOLDEN.dial.inputs);
    expect(mergeInputs('', [])).toBe(encodeInputs([]));
  });
});
