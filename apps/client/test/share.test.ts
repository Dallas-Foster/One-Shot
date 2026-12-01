// T17: the share card's exact text (docs/spec-client.md, Share card) and copying it.
import { describe, expect, it } from 'vitest';
import {
  SHARE_DOMAIN,
  copyText,
  outcomeLabel,
  phaseSquare,
  phaseSquares,
  shareCard,
  type ShareInput,
} from '../src/ui/share';

const card: ShareInput = {
  week: 12,
  score: 4_180_000,
  escaped: true,
  clean: true,
  // vs medians: faster, faster, within 20%, more than 20% slower
  phases: { infiltrate: 1_000, crack: 300, loot: 450, getaway: 900 },
  medians: { infiltrate: 1_200, crack: 360, loot: 400, getaway: 700 },
  leftInVault: 0,
  rank: 312,
  of: 18_402,
};

describe('share card', () => {
  it('matches the spec example exactly', () => {
    expect(shareCard(card)).toBe(
      'ONE JOB #12 · 4,180,000 pts · Clean getaway\n🟩🟩🟨🟥  #312 of 18,402\none-job.dev/12',
    );
    expect(SHARE_DOMAIN).toBe('one-job.dev');
  });

  it('colours a phase green when faster than the median, yellow within 20%, red beyond', () => {
    expect(phaseSquare(99, 100, false)).toBe('green');
    expect(phaseSquare(100, 100, false)).toBe('yellow');
    expect(phaseSquare(120, 100, false)).toBe('yellow');
    expect(phaseSquare(121, 100, false)).toBe('red');
    expect(phaseSquare(50, 100, true)).toBe('red'); // money lost here
    expect(phaseSquare(null, 100, false)).toBe('red'); // never got there
    expect(phaseSquare(500, null, false)).toBe('green'); // first validated run of the week
  });

  it('marks red where money was lost: left in the vault, or caught', () => {
    expect(phaseSquares({ ...card, leftInVault: 500 })[2]).toBe('red');
    const caught = { ...card, escaped: false, clean: false, score: 1_050_000 };
    expect(phaseSquares(caught)[3]).toBe('red');
    expect(shareCard(caught).split('\n')[0]).toBe('ONE JOB #12 · 1,050,000 pts · Caught');
    const early = {
      ...caught,
      phases: { infiltrate: null, crack: null, loot: null, getaway: null },
    };
    expect(shareCard(early).split('\n')[1]).toBe('🟥🟥🟥🟥  #312 of 18,402');
  });

  it('names the outcome', () => {
    expect(outcomeLabel({ escaped: true, clean: true, score: 900 })).toBe('Clean getaway');
    expect(outcomeLabel({ escaped: true, clean: false, score: 900 })).toBe('Escaped');
    expect(outcomeLabel({ escaped: true, clean: true, score: 0 })).toBe('Escaped');
    expect(outcomeLabel({ escaped: false, clean: false, score: 50 })).toBe('Caught');
  });

  it('never says "of" fewer crews than the rank', () => {
    expect(shareCard({ ...card, rank: 3, of: 2 }).split('\n')[1]).toBe('🟩🟩🟨🟥  #3 of 3');
  });
});

describe('copyText', () => {
  it('copies with the async clipboard', async () => {
    let copied = '';
    const ok = await copyText('hello', {
      clipboard: { writeText: async (t) => void (copied = t) },
    });
    expect(ok).toBe(true);
    expect(copied).toBe('hello');
  });

  it('reports failure when no way to copy is available', async () => {
    const refused = { writeText: () => Promise.reject(new Error('denied')) };
    expect(await copyText('x', { clipboard: refused })).toBe(false);
    expect(await copyText('x', {})).toBe(false);
  });
});
