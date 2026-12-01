// Server error reports (Sentry) and business events (PostHog) without SDKs; the payloads come from
// packages/shared/src/telemetry.ts. Errors: 5xx responses, failed background jobs and crashes, at
// most MAX_ERRORS_PER_MINUTE and each distinct message once a minute. Events (purchases, ranked
// run verdicts) carry no player id: distinct_id "server". Off without SENTRY_DSN / POSTHOG_KEY.
import { randomUUID } from 'node:crypto';
import {
  envelope,
  errorEvent,
  parseDsn,
  posthogBatch,
  posthogBatchUrl,
  type CaptureEvent,
  type EventName,
  type EventProps,
} from '@one-job/shared';

export const MAX_ERRORS_PER_MINUTE = 20;
const MINUTE_MS = 60_000;
const BATCH_SIZE = 20;

export type ServerTelemetry = {
  error(err: unknown, extra?: Record<string, unknown>): void;
  event<K extends EventName>(name: K, props: EventProps[K]): void;
  /** Send queued events now (on a timer and at shutdown). */
  flush(): Promise<void>;
};

export type TelemetryOptions = {
  sentryDsn: string | undefined;
  posthogKey: string | undefined;
  posthogHost: string | undefined;
  release: string;
  environment: string;
  fetchFn: typeof fetch;
  now(): number;
  onSendError?(err: unknown): void;
};

export function createServerTelemetry(o: TelemetryOptions): ServerTelemetry {
  const dsn = parseDsn(o.sentryDsn);
  const queue: CaptureEvent[] = [];
  let windowStart = 0;
  let inWindow = 0;
  const seen = new Set<string>();

  const post = (url: string, body: string): Promise<void> =>
    o
      .fetchFn(url, {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        signal: AbortSignal.timeout(10_000),
      })
      .then(
        () => undefined,
        (err: unknown) => o.onSendError?.(err),
      );

  const flush = async (): Promise<void> => {
    if (o.posthogKey === undefined || queue.length === 0) return;
    await post(posthogBatchUrl(o.posthogHost), posthogBatch(o.posthogKey, queue.splice(0)));
  };

  return {
    error(err, extra) {
      if (dsn === null) return;
      const now = o.now();
      if (now - windowStart >= MINUTE_MS) {
        windowStart = now;
        inWindow = 0;
        seen.clear();
      }
      const key = err instanceof Error ? `${err.name}:${err.message}` : String(err);
      if (inWindow >= MAX_ERRORS_PER_MINUTE || seen.has(key)) return;
      inWindow++;
      seen.add(key);
      const event = errorEvent(err, {
        eventId: randomUUID().replace(/-/g, ''),
        now,
        release: o.release,
        environment: o.environment,
        platform: 'node',
        tags: { service: 'api' },
        ...(extra === undefined ? {} : { extra }),
      });
      void post(dsn.endpoint, envelope(event, dsn, now));
    },
    event(name, props) {
      if (o.posthogKey === undefined) return;
      queue.push({
        event: name,
        distinctId: 'server',
        properties: { ...props },
        timestamp: o.now(),
      });
      if (queue.length >= BATCH_SIZE) void flush();
    },
    flush,
  };
}

/** Telemetry that does nothing (tests). */
export const noTelemetry: ServerTelemetry = {
  error: () => undefined,
  event: () => undefined,
  flush: () => Promise.resolve(),
};
