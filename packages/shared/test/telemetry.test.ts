// Error report and analytics payload builders (Sentry envelopes, PostHog batches).
import { describe, expect, it } from 'vitest';
import {
  envelope,
  errorEvent,
  parseDsn,
  parseStack,
  posthogBatch,
  posthogBatchUrl,
} from '../src/telemetry';

const DSN = 'https://abc123@o42.ingest.us.sentry.io/4507';

describe('parseDsn', () => {
  it('turns a DSN into the envelope endpoint', () => {
    expect(parseDsn(DSN)).toEqual({
      endpoint:
        'https://o42.ingest.us.sentry.io/api/4507/envelope/?sentry_key=abc123&sentry_version=7&sentry_client=one-job%2F1.0',
      publicKey: 'abc123',
      dsn: DSN,
    });
    expect(parseDsn('https://k@sentry.example.com/sub/7')?.endpoint).toMatch(
      /^https:\/\/sentry\.example\.com\/sub\/api\/7\/envelope\//,
    );
  });

  it('refuses missing or malformed DSNs', () => {
    expect(parseDsn(undefined)).toBeNull();
    expect(parseDsn('')).toBeNull();
    expect(parseDsn('not a url')).toBeNull();
    expect(parseDsn('https://o42.ingest.sentry.io/4507')).toBeNull(); // no key
    expect(parseDsn('https://k@o42.ingest.sentry.io/')).toBeNull(); // no project
  });
});

describe('parseStack', () => {
  it('reads V8 and Firefox frames, oldest first', () => {
    const v8 =
      'Error: boom\n    at inner (https://one-job.dev/a.js:10:5)\n    at https://one-job.dev/a.js:20:1';
    expect(parseStack(v8)).toEqual([
      { function: '?', filename: 'https://one-job.dev/a.js', lineno: 20, colno: 1 },
      { function: 'inner', filename: 'https://one-job.dev/a.js', lineno: 10, colno: 5 },
    ]);
    expect(parseStack('inner@https://one-job.dev/a.js:3:4')).toEqual([
      { function: 'inner', filename: 'https://one-job.dev/a.js', lineno: 3, colno: 4 },
    ]);
    expect(parseStack(undefined)).toEqual([]);
  });
});

describe('errorEvent and envelope', () => {
  it('describes the error with release and tags, and no user', () => {
    const err = new TypeError('x is undefined');
    const ev = errorEvent(err, {
      eventId: 'f'.repeat(32),
      now: 1_000_000,
      release: 'abc1234',
      environment: 'production',
      platform: 'javascript',
      tags: { build: 'site' },
      url: 'https://one-job.dev/',
    });
    expect(ev).toMatchObject({
      event_id: 'f'.repeat(32),
      timestamp: 1000,
      level: 'error',
      release: 'abc1234',
      tags: { build: 'site' },
      request: { url: 'https://one-job.dev/' },
      exception: { values: [{ type: 'TypeError', value: 'x is undefined' }] },
    });
    expect(ev).not.toHaveProperty('user');
    expect(errorEvent('plain string', { ...ctxOf(), platform: 'node' })).toMatchObject({
      exception: { values: [{ type: 'Error', value: 'plain string' }] },
    });
    const dsn = parseDsn(DSN);
    if (dsn === null) throw new Error('bad dsn');
    const lines = envelope(ev, dsn, 1_000_000).trim().split('\n');
    expect(lines).toHaveLength(3);
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({ event_id: 'f'.repeat(32), dsn: DSN });
    expect(JSON.parse(lines[1] ?? '')).toEqual({ type: 'event' });
  });
});

function ctxOf() {
  return {
    eventId: '0'.repeat(32),
    now: 0,
    release: 'dev',
    environment: 'test',
    tags: {},
  };
}

describe('PostHog batches', () => {
  it('builds the batch body and URL', () => {
    expect(posthogBatchUrl(undefined)).toBe('https://us.i.posthog.com/batch/');
    expect(posthogBatchUrl('https://eu.i.posthog.com/')).toBe('https://eu.i.posthog.com/batch/');
    const body = JSON.parse(
      posthogBatch('phc_key', [
        { event: 'equip', distinctId: 'anon-1', properties: { item_id: 'hockey' }, timestamp: 0 },
      ]),
    );
    expect(body).toEqual({
      api_key: 'phc_key',
      batch: [
        {
          event: 'equip',
          properties: { distinct_id: 'anon-1', $lib: 'one-job', item_id: 'hockey' },
          timestamp: '1970-01-01T00:00:00.000Z',
        },
      ],
    });
  });
});
