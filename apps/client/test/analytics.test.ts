// Analytics (consent-gated PostHog batches), error reports (Sentry envelopes), which events each
// screen change sends, ad events, and the legal links / bug report.
import { describe, expect, it } from 'vitest';
import { createAnalytics, BATCH_SIZE } from '../src/analytics/analytics';
import { createErrorReporter, MAX_REPORTS } from '../src/analytics/errors';
import { phaseLost, transitionEvents } from '../src/analytics/screen-events';
import { adEvent } from '../src/analytics/app-hooks';
import { bugReportHref, LEGAL_LINKS, SUPPORT_EMAIL } from '../src/ui/legal';
import type { RunResult } from '../src/game/result';
import type { Screen } from '../src/app/state';

type Sent = { url: string; body: string };

function analytics(consent: boolean, key: string | null = 'phc_test') {
  const sent: Sent[] = [];
  const tracked: string[] = [];
  let on = consent;
  const a = createAnalytics({
    key: key ?? undefined,
    host: undefined,
    build: 'site',
    release: 'abc1234',
    consented: () => on,
    distinctId: () => 'anon-1',
    now: () => 0,
    send: (url, body) => sent.push({ url, body }),
    onTrack: (name) => tracked.push(name),
  });
  return { a, sent, tracked, setConsent: (v: boolean) => (on = v) };
}

describe('analytics', () => {
  it('sends nothing without consent, and drops rather than holds events', () => {
    const t = analytics(false);
    t.a.track('equip', { item_id: 'hockey' });
    t.a.flush();
    expect(t.sent).toEqual([]);
    expect(t.a.queued).toBe(0);
    expect(t.tracked).toEqual(['equip']); // the dev overlay still sees it
    t.setConsent(true);
    t.a.flush();
    expect(t.sent).toEqual([]); // the earlier event was not kept
  });

  it('sends nothing without a PostHog key', () => {
    const t = analytics(true, null);
    t.a.track('equip', { item_id: 'hockey' });
    t.a.flush();
    expect(t.sent).toEqual([]);
  });

  it('batches events with the build and release, flushing when the batch is full', () => {
    const t = analytics(true);
    t.a.track('equip', { item_id: 'hockey' });
    expect(t.sent).toEqual([]);
    t.a.flush();
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0]?.url).toBe('https://us.i.posthog.com/batch/');
    const body = JSON.parse(t.sent[0]?.body ?? '{}');
    expect(body.batch[0]).toMatchObject({
      event: 'equip',
      properties: { distinct_id: 'anon-1', item_id: 'hockey', build: 'site', release: 'abc1234' },
    });
    for (let i = 0; i < BATCH_SIZE; i++) t.a.track('shot_resume', {});
    expect(t.sent).toHaveLength(2);
    expect(t.a.queued).toBe(0);
  });
});

describe('error reports', () => {
  const reporter = (dsn: string | undefined) => {
    const sent: Sent[] = [];
    const r = createErrorReporter({
      dsn,
      build: 'site',
      release: 'abc1234',
      environment: 'production',
      url: () => 'https://one-job.dev/',
      now: () => 0,
      eventId: () => 'e'.repeat(32),
      send: (url, body) => sent.push({ url, body }),
    });
    return { r, sent };
  };

  it('sends each distinct error once, at most MAX_REPORTS a page, with no user', () => {
    const t = reporter('https://key@o1.ingest.sentry.io/2');
    expect(t.r.report(new Error('boom'))).toBe(true);
    expect(t.r.report(new Error('boom'))).toBe(false);
    expect(t.sent[0]?.url).toMatch(/^https:\/\/o1\.ingest\.sentry\.io\/api\/2\/envelope\//);
    const event = JSON.parse(t.sent[0]?.body.trim().split('\n')[2] ?? '{}');
    expect(event).toMatchObject({ release: 'abc1234', tags: { build: 'site' } });
    expect(event).not.toHaveProperty('user');
    for (let i = 0; i < MAX_REPORTS + 5; i++) t.r.report(new Error(`e${i}`));
    expect(t.sent).toHaveLength(MAX_REPORTS);
  });

  it('does nothing without a DSN', () => {
    const t = reporter(undefined);
    expect(t.r.report(new Error('boom'))).toBe(false);
    expect(t.sent).toEqual([]);
  });
});

const result = (over: Partial<RunResult> = {}): RunResult => ({
  mode: 'dry',
  buildingId: 'building-002',
  buildingName: 'Halloway & Finch Auction House',
  entry: 1,
  escaped: true,
  clean: true,
  score: 1_224_000,
  carried: 600,
  bags: 2,
  ticks: 5400,
  phases: { infiltrate: 1200, crack: 300, loot: 900, getaway: 3000 },
  leftInVault: 0,
  vaultOpened: true,
  ...over,
});

describe('screen events', () => {
  const info = { buildingId: 'building-002', dryRunsBefore: 4 };
  const names = (from: Screen, to: Screen, a: Parameters<typeof transitionEvents>[2]) =>
    transitionEvents(from, to, a, info).map((e) => e.name);

  it('tracks run starts and ends for the rookie job, dry runs and the shot', () => {
    expect(
      names(
        { name: 'entry' },
        { name: 'run', mode: 'dry', entry: 1 },
        { type: 'pickEntry', entry: 1 },
      ),
    ).toEqual(['dry_start']);
    const r = result();
    const ended = transitionEvents(
      { name: 'run', mode: 'dry', entry: 1 },
      { name: 'results', result: r },
      { type: 'runEnded', result: r },
      info,
    );
    expect(ended).toEqual([
      {
        name: 'dry_end',
        props: {
          building: 'building-002',
          entry: 1,
          score: 1_224_000,
          ticks: 5400,
          caught: false,
          clean: true,
          reason: 'escaped',
        },
      },
      { name: 'results_view', props: { mode: 'dry', rank: null } },
    ]);
    expect(
      names({ name: 'run', mode: 'rookie', entry: 0 }, { name: 'week' }, { type: 'quitRun' }),
    ).toEqual(['rookie_end']);
    const shot = { info: { runId: 'r', weekId: 1, seed: 1, entry: 0 }, stored: null } as never;
    expect(
      transitionEvents(
        { name: 'walkIn' },
        { name: 'ranked', shot },
        { type: 'shotStarted', shot },
        info,
      ),
    ).toEqual([{ name: 'shot_start', props: { dry_runs_before: 4 } }]);
  });

  it('tracks the sign-in prompt with what triggered it, and where the shop was opened', () => {
    const prompt = transitionEvents(
      { name: 'week' },
      { name: 'signIn', back: { name: 'week' }, then: 'walkIn' },
      { type: 'takeShot', signedIn: false },
      info,
    );
    expect(prompt).toEqual([{ name: 'signin_prompt', props: { trigger: 'shot' } }]);
    const shop = transitionEvents(
      { name: 'week' },
      { name: 'shop', back: { name: 'week' }, checkout: null },
      { type: 'shop' },
      info,
    );
    expect(shop).toEqual([{ name: 'shop_open', props: { source: 'week' } }]);
  });

  it('names the first phase a run never finished for the debrief', () => {
    expect(phaseLost(result())).toBeNull();
    expect(
      phaseLost(result({ phases: { infiltrate: 90, crack: null, loot: null, getaway: null } })),
    ).toBe('crack');
  });
});

describe('ad events', () => {
  it('maps the ad director to the spec events', () => {
    expect(adEvent({ phase: 'request', type: 'midgame', placement: 'results>week' })).toEqual({
      name: 'ad_request',
      props: { type: 'midgame', placement: 'results>week' },
    });
    expect(
      adEvent({ phase: 'error', type: 'rewarded', placement: 'loot_bonus', error: 'no fill' })
        .props,
    ).toMatchObject({ error: 'no fill' });
    expect(adEvent({ phase: 'reward', type: 'rewarded', placement: 'scout_cam' })).toEqual({
      name: 'reward_granted',
      props: { placement: 'scout_cam' },
    });
  });
});

describe('legal links and bug reports', () => {
  it('links the three policy pages and mails support with the context filled in', () => {
    expect(LEGAL_LINKS.map((l) => l.href)).toEqual(['/privacy', '/terms', '/refunds']);
    const href = bugReportHref({
      build: 'site',
      release: 'abc1234',
      screen: 'title',
      userAgent: 'UA/1',
    });
    expect(href.startsWith(`mailto:${SUPPORT_EMAIL}?subject=`)).toBe(true);
    const body = decodeURIComponent(href.split('body=')[1] ?? '');
    expect(body).toContain('Build: site abc1234');
    expect(body).toContain('Screen: title');
    expect(body).toContain('Browser: UA/1');
  });
});
