// Error reports (Sentry) and analytics batches (PostHog) without their SDKs, as with Stripe and
// Resend: pure builders for what to POST, shared by the client and the server, which only send.
// Sentry: an "envelope" to https://<host>/api/<project>/envelope/ (https://develop.sentry.dev/sdk/envelopes/).
// PostHog: a JSON batch to <host>/batch/ (https://posthog.com/docs/api/capture).
// Both are sent as text/plain so browsers need no CORS preflight.

export type Dsn = { endpoint: string; publicKey: string; dsn: string };

/** https://<key>@<host>/<project> → the envelope endpoint and key, or null if malformed. */
export function parseDsn(dsn: string | undefined): Dsn | null {
  if (dsn === undefined) return null;
  // scheme://key@host[/prefix…]/project-id (no URL global here: the package has no DOM types).
  const m = /^(https?):\/\/([^@/:\s]+)(?::[^@/\s]*)?@([^/\s]+)\/(?:(.+)\/)?(\d+)\/?$/.exec(dsn);
  if (m === null) return null;
  const [, scheme, key, host, prefix, id] = m;
  const q = `sentry_key=${key ?? ''}&sentry_version=7&sentry_client=one-job%2F1.0`;
  const path = prefix === undefined ? '' : `/${prefix}`;
  return {
    endpoint: `${scheme ?? 'https'}://${host ?? ''}${path}/api/${id ?? ''}/envelope/?${q}`,
    publicKey: key ?? '',
    dsn,
  };
}

export type StackFrame = { function: string; filename: string; lineno: number; colno: number };

/** Frames from a V8 ("at f (url:1:2)") or Firefox/Safari ("f@url:1:2") stack, oldest first. */
export function parseStack(stack: string | undefined): StackFrame[] {
  if (stack === undefined) return [];
  const frames: StackFrame[] = [];
  for (const line of stack.split('\n')) {
    const v8 = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/.exec(line);
    const ff = /^\s*(.*?)@(.+?):(\d+):(\d+)\s*$/.exec(line);
    const m = v8 ?? ff;
    if (m === null) continue;
    frames.push({
      function: m[1] === undefined || m[1] === '' ? '?' : m[1],
      filename: m[2] ?? '?',
      lineno: Number(m[3]),
      colno: Number(m[4]),
    });
  }
  return frames.reverse();
}

export type ErrorContext = {
  eventId: string; // 32 hex characters
  now: number; // ms since the epoch
  release: string;
  environment: string; // e.g. production, development
  platform: 'javascript' | 'node';
  tags: Record<string, string>;
  url?: string;
  extra?: Record<string, unknown>;
};

/** A Sentry error event for anything thrown. Carries no user id. */
export function errorEvent(err: unknown, c: ErrorContext): Record<string, unknown> {
  const e =
    err instanceof Error ? err : new Error(typeof err === 'string' ? err : JSON.stringify(err));
  const frames = parseStack(e.stack);
  return {
    event_id: c.eventId,
    timestamp: c.now / 1000,
    platform: c.platform,
    level: 'error',
    release: c.release,
    environment: c.environment,
    tags: c.tags,
    ...(c.url === undefined ? {} : { request: { url: c.url } }),
    ...(c.extra === undefined ? {} : { extra: c.extra }),
    exception: {
      values: [
        {
          type: e.name,
          value: e.message,
          ...(frames.length === 0 ? {} : { stacktrace: { frames } }),
        },
      ],
    },
  };
}

/** The envelope body for one event. */
export function envelope(event: Record<string, unknown>, dsn: Dsn, now: number): string {
  const header = {
    event_id: event['event_id'],
    sent_at: new Date(now).toISOString(),
    dsn: dsn.dsn,
  };
  return `${JSON.stringify(header)}\n${JSON.stringify({ type: 'event' })}\n${JSON.stringify(event)}\n`;
}

export type CaptureEvent = {
  event: string;
  distinctId: string;
  properties: Record<string, unknown>;
  timestamp: number; // ms since the epoch
};

/** PostHog's ingestion host, defaulting to the US cloud. */
export function posthogBatchUrl(host: string | undefined): string {
  const base = host === undefined || host === '' ? 'https://us.i.posthog.com' : host;
  return `${base.replace(/\/+$/, '')}/batch/`;
}

/** The JSON body for a PostHog batch. */
export function posthogBatch(apiKey: string, events: readonly CaptureEvent[]): string {
  return JSON.stringify({
    api_key: apiKey,
    batch: events.map((e) => ({
      event: e.event,
      properties: { distinct_id: e.distinctId, $lib: 'one-job', ...e.properties },
      timestamp: new Date(e.timestamp).toISOString(),
    })),
  });
}
