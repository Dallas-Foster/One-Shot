// T17: what the ranked and social screens show, from their pure model functions.
import { describe, expect, it } from 'vitest';
import type { ResultsResponse, SplitsJson } from '@one-job/shared';
import { ApiError } from '../src/app/api';
import { shotOf, shotShare } from '../src/app/ranked-after';
import { startError } from '../src/app/ranked-flow';
import { DAY_MS, weekStart } from '../src/app/calendar';
import type { RunResult } from '../src/game/result';
import { rankedDebriefModel } from '../src/ui/screens/debrief';
import { addFriendError, friendsModel } from '../src/ui/screens/friends';
import { rankedResultsModel } from '../src/ui/screens/ranked-results';
import { resumeModel } from '../src/ui/screens/resume';
import { signInError, signInModel } from '../src/ui/screens/sign-in';
import {
  counterText,
  holdProgress,
  maskName,
  walkInModel,
  HOLD_MS,
} from '../src/ui/screens/walk-in';
import { rankedLine, type WeekView } from '../src/ui/screens/week';
import { building1 } from './helpers';

const splits: SplitsJson = {
  vaultReached: 1_200,
  vaultOpen: 1_560,
  lastLoot: 2_100,
  end: 2_850,
  leftInVault: 0,
  lossReason: null,
};
const local: RunResult = {
  mode: 'ranked',
  buildingId: 'building-001',
  buildingName: 'Copperline Savings Bank',
  entry: 0,
  escaped: true,
  clean: true,
  score: 4_180_000,
  carried: 3_483,
  bags: 4,
  ticks: 2_850,
  phases: { infiltrate: 1_200, crack: 360, loot: 540, getaway: 750 },
  leftInVault: 0,
  vaultOpened: true,
};
const MEDIANS = { infiltrate: 1_300, crack: 400, loot: 500, getaway: 700 };
const results = (over: Partial<ResultsResponse> = {}): ResultsResponse => ({
  weekId: 12,
  runId: '6f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f',
  status: 'finished',
  final: false,
  claimedScore: 4_180_000,
  claimedTicks: 2_850,
  provisionalRank: 312,
  crews: 18_402,
  medians: MEDIANS,
  result: null,
  above: null,
  top: null,
  ...over,
});
const validated = results({
  status: 'validated',
  result: {
    score: 4_180_000,
    ticks: 2_850,
    clean: true,
    caught: false,
    splits,
    rank: 311,
    of: 9_000,
  },
  above: {
    displayName: 'velvet',
    rank: 310,
    score: 4_200_000,
    ticks: 2_700,
    splits: { ...splits, end: 2_700 },
  },
  top: {
    displayName: 'ace',
    rank: 1,
    score: 6_020_000,
    ticks: 2_400,
    splits: { ...splits, vaultReached: 900 },
  },
});
const SENT = {
  kind: 'sent' as const,
  response: {
    runId: results().runId,
    status: 'finished' as const,
    provisionalRank: 312,
    crews: 18_402,
  },
};

describe('walk-in', () => {
  it('fills the hold over three seconds', () => {
    expect(HOLD_MS).toBe(3_000);
    expect([0, 1_500, 3_000, 9_000, -5].map(holdProgress)).toEqual([0, 0.5, 1, 1, 0]);
  });

  it('lists the entries, names the mask and shows the live counter', () => {
    const m = walkInModel(building1(), 'paper-bag');
    expect(m.entries.map((e) => e.name)).toEqual(['Front door', 'Loading yard']);
    expect(m.mask).toBe('Paper Bag');
    expect(maskName('chrome-skull')).toBe('Chrome Skull');
    const w = {
      online: true,
      number: 12,
      buildingId: 'b',
      crews: 18_402,
      topTake: 6_020_000,
      note: null,
    };
    expect(counterText(w)).toBe('18,402 thieves have gone in this week. #1: 6,020,000 pts');
    expect(counterText({ ...w, crews: 0, topTake: null })).toBe(
      '0 thieves have gone in this week.',
    );
  });

  it('explains a refused start', () => {
    expect(startError(new ApiError(409, 'shot_taken'))).toContain('already taken');
    expect(startError(new ApiError(0, 'network'))).toContain('not spent');
  });
});

describe('sign-in gate', () => {
  it('explains why and walks through sending the link', () => {
    expect(signInModel('shot', { kind: 'idle' }).reason).toBe(
      'One shot per person. Sign in to lock yours in.',
    );
    expect(signInModel('shot', { kind: 'sending' }).busy).toBe(true);
    const sent = signInModel('friends', { kind: 'sent', email: 'a@b.co' });
    expect(sent).toMatchObject({ sent: true, busy: false });
    expect(sent.status).toContain('a@b.co');
    expect(signInError('rate_limited')).toContain('Wait');
  });
});

describe('ranked results', () => {
  it('locks in, then shows the provisional rank and the share card', () => {
    expect(rankedResultsModel(local, 12, null, null)).toMatchObject({
      money: '4,180,000 pts',
      heading: 'Escaped',
      clean: true,
      rank: '',
      status: 'Locking in your score…',
      share: null,
    });
    const m = rankedResultsModel(local, 12, SENT, results());
    expect(m.rank).toBe('Provisional rank #312 of 18,402');
    expect(m.status).toBe('Checking your run…');
    expect(m.share).toBe(
      // loot 540 and getaway 750 are within 20% of the medians 500 and 700: yellow
      'ONE JOB #12 · 4,180,000 pts · Clean getaway\n🟩🟩🟨🟨  #312 of 18,402\none-job.dev/12',
    );
  });

  it('shows the verified rank once validated', () => {
    const m = rankedResultsModel(local, 12, SENT, validated);
    expect(m.rank).toBe('Rank #311 of 18,402 · final on Monday');
    expect(m.status).toBe('Verified by the server.');
    expect(m.share?.split('\n')[1]).toBe('🟩🟩🟨🟨  #311 of 18,402');
  });

  it('says when the score is saved offline or cannot count', () => {
    expect(rankedResultsModel(local, 12, { kind: 'offline' }, null).status).toContain(
      'Saved on this device',
    );
    const gone = { kind: 'failed' as const, error: new ApiError(409, 'run_not_active') };
    expect(rankedResultsModel(local, 12, gone, null)).toMatchObject({ error: true });
  });
});

describe('ranked debrief', () => {
  it('compares each phase with the crew above and #1', () => {
    const m = rankedDebriefModel(validated, null);
    expect(m.phases[0]).toEqual({ label: 'Infiltrate', you: '0:40', above: '0:40', top: '0:30' });
    expect(m.phases[3]).toEqual({ label: 'Getaway', you: '0:25', above: '0:20', top: '0:25' });
    expect(m.aboveLabel).toBe('#310 velvet');
    expect(m.topLabel).toBe('#1 ace');
    expect(m.foot).toBe('You are #311 of 9,000 (so far).');
  });

  it('shows your own times while the run is checked', () => {
    const m = rankedDebriefModel(results(), local);
    expect(m.phases[1]?.you).toBe('0:12');
    expect(m.phases[1]?.above).toBe('—');
    expect(m.foot).toContain('Checking your run');
  });

  it('builds the share card from the server results too', () => {
    expect(shotShare(validated, null)?.split('\n')[0]).toBe(
      'ONE JOB #12 · 4,180,000 pts · Clean getaway',
    );
    expect(shotShare(results(), null)).toBeNull(); // nothing to show before validation
    expect(shotShare(results({ provisionalRank: null }), local)).toBeNull();
  });
});

describe('week shot line', () => {
  const MON = weekStart(Date.UTC(2026, 11, 2));
  const view = (shot: ResultsResponse | null): WeekView => ({
    info: { online: true, number: 12, buildingId: 'b', crews: 1, topTake: null, note: null },
    global: null,
    friends: null,
    shot,
    signedIn: true,
  });

  it('offers resume for a running shot and shows a taken one', () => {
    const sat = MON + 5 * DAY_MS;
    expect(rankedLine(view(results({ status: 'started' })), sat).action).toBe('resume');
    expect(rankedLine(view(results()), sat)).toMatchObject({
      action: null,
      taken: 'Shot taken: 4,180,000 pts, rank #312 (provisional)',
      debrief: true,
    });
    expect(rankedLine(view({ ...validated, final: true }), sat).taken).toBe(
      'Shot taken: 4,180,000 pts, rank #311',
    );
  });
});

describe('friends', () => {
  it('shows your code and list when signed in, and asks guests to sign in', () => {
    const friend = { displayName: 'bo', friendCode: 'ZX23CD', isFounder: false, mask: null };
    const base = { online: true, code: 'AB23CD', friends: [friend], status: '', error: false };
    expect(friendsModel({ ...base, signedIn: true })).toMatchObject({
      code: 'AB23CD',
      names: ['bo'],
      canAdd: true,
      signIn: false,
    });
    expect(friendsModel({ ...base, signedIn: false })).toMatchObject({
      code: null,
      canAdd: false,
      signIn: true,
    });
    expect(friendsModel({ ...base, online: false, signedIn: true }).canAdd).toBe(false);
    expect(addFriendError('not_found')).toBe('Nobody has that code.');
  });
});

describe('resume', () => {
  it('says where the shot picks up', () => {
    expect(resumeModel(0).detail).toContain('from the start');
    expect(resumeModel(30 * 75).detail).toContain('1:15');
  });

  it('turns an active run into a shot to resume', () => {
    const shot = shotOf({
      runId: results().runId,
      weekId: 12,
      entry: 1,
      seed: 9,
      unlockedFloors: 3,
      buildingId: 'building-001',
      buildingVersion: 1,
      inputs: 'AAAB',
      lastTick: 60,
      startedAt: '2026-12-04T12:00:00.000Z',
    });
    expect(shot.stored).toEqual({ inputs: 'AAAB', lastTick: 60 });
    expect(shot.info).toEqual({
      runId: results().runId,
      weekId: 12,
      entry: 1,
      seed: 9,
      unlockedFloors: 3,
      buildingId: 'building-001',
      buildingVersion: 1,
    });
  });
});
