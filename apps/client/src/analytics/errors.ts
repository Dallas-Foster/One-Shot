// Error reports to Sentry (no SDK; packages/shared/src/telemetry.ts builds the envelope). Uncaught
// errors and unhandled promise rejections are reported with the build, release and page, never a
// player id. At most MAX_REPORTS per page load, and each distinct message once.
import { envelope, errorEvent, parseDsn } from '@one-job/shared';

export const MAX_REPORTS = 10;

export type ErrorDeps = {
  dsn: string | undefined;
  build: string;
  release: string;
  environment: string;
  url(): string;
  now(): number;
  /** 32 hex characters. */
  eventId(): string;
  send(url: string, body: string): void;
};

export type ErrorReporter = { report(err: unknown, extra?: Record<string, unknown>): boolean };

export function createErrorReporter(d: ErrorDeps): ErrorReporter {
  const dsn = parseDsn(d.dsn);
  const seen = new Set<string>();
  let sent = 0;
  return {
    report(err, extra) {
      if (dsn === null || sent >= MAX_REPORTS) return false;
      const key = err instanceof Error ? `${err.name}:${err.message}` : String(err);
      if (seen.has(key)) return false;
      seen.add(key);
      sent++;
      const now = d.now();
      const event = errorEvent(err, {
        eventId: d.eventId(),
        now,
        release: d.release,
        environment: d.environment,
        platform: 'javascript',
        tags: { build: d.build },
        url: d.url(),
        ...(extra === undefined ? {} : { extra }),
      });
      d.send(dsn.endpoint, envelope(event, dsn, now));
      return true;
    },
  };
}

type ErrorTarget = {
  addEventListener(type: 'error', cb: (e: { error?: unknown; message?: string }) => void): void;
  addEventListener(type: 'unhandledrejection', cb: (e: { reason?: unknown }) => void): void;
};

/** Report uncaught errors and unhandled rejections from `target` (window). */
export function installErrorHandlers(target: ErrorTarget, r: ErrorReporter): void {
  target.addEventListener('error', (e) => {
    r.report(e.error ?? e.message ?? 'unknown error');
  });
  target.addEventListener('unhandledrejection', (e) => {
    r.report(e.reason ?? 'unhandled rejection');
  });
}
