// Server error reports and business events: off without keys, rate-limited, no player ids.
import { describe, expect, it } from 'vitest';
import { MAX_ERRORS_PER_MINUTE, createServerTelemetry } from '../telemetry';

function setup(keys: { dsn?: string; posthog?: string }) {
  const sent: { url: string; body: string }[] = [];
  let now = 1_000_000;
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), body: String(init?.body ?? '') });
    return new Response('{}');
  }) as typeof fetch;
  const t = createServerTelemetry({
    sentryDsn: keys.dsn,
    posthogKey: keys.posthog,
    posthogHost: undefined,
    release: 'abc1234',
    environment: 'production',
    fetchFn,
    now: () => now,
  });
  return { t, sent, tick: (ms: number) => (now += ms) };
}

describe('server telemetry', () => {
  it('sends nothing without SENTRY_DSN or POSTHOG_KEY', async () => {
    const s = setup({});
    s.t.error(new Error('boom'));
    s.t.event('shot_validated', { score: 1, ticks: 2 });
    await s.t.flush();
    expect(s.sent).toEqual([]);
  });

  it('reports each distinct error once a minute, at most the limit, tagged with the release', async () => {
    const s = setup({ dsn: 'https://key@o1.ingest.sentry.io/9' });
    s.t.error(new Error('db down'));
    s.t.error(new Error('db down'));
    await Promise.resolve();
    expect(s.sent).toHaveLength(1);
    const event = JSON.parse(s.sent[0]?.body.trim().split('\n')[2] ?? '{}');
    expect(event).toMatchObject({ platform: 'node', release: 'abc1234', tags: { service: 'api' } });
    for (let i = 0; i < MAX_ERRORS_PER_MINUTE + 5; i++) s.t.error(new Error(`e${i}`));
    await Promise.resolve();
    expect(s.sent).toHaveLength(MAX_ERRORS_PER_MINUTE);
    s.tick(60_000); // a new minute: the same error is reported again
    s.t.error(new Error('db down'));
    await Promise.resolve();
    expect(s.sent).toHaveLength(MAX_ERRORS_PER_MINUTE + 1);
  });

  it('batches business events under the "server" id, never a player', async () => {
    const s = setup({ posthog: 'phc_server' });
    s.t.event('purchase_complete', { item_id: 'gold-bar', amount_cents: 499, provider: 'stripe' });
    s.t.event('shot_rejected', { reason: 'hash mismatch' });
    expect(s.sent).toEqual([]);
    await s.t.flush();
    expect(s.sent).toHaveLength(1);
    const body = JSON.parse(s.sent[0]?.body ?? '{}');
    expect(body.api_key).toBe('phc_server');
    expect(body.batch.map((e: { event: string }) => e.event)).toEqual([
      'purchase_complete',
      'shot_rejected',
    ]);
    expect(body.batch[0].properties).toMatchObject({ distinct_id: 'server', item_id: 'gold-bar' });
  });
});
