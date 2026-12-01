// Analytics (docs/spec-analytics.md): typed events from packages/shared/src/events.ts, queued and
// sent to PostHog in batches. Nothing is sent without a PostHog key or before the player agrees
// (the stats prompt, then Profile → Settings); events are dropped, not held. Every event gets the
// build (site | crazygames) and release. The distinct id is a random id kept only with consent.
import {
  posthogBatch,
  posthogBatchUrl,
  type CaptureEvent,
  type EventName,
  type EventProps,
} from '@one-job/shared';

/** Flush when this many events are queued (and on a timer and when the page is hidden). */
export const BATCH_SIZE = 20;

export type AnalyticsDeps = {
  key: string | undefined;
  host: string | undefined;
  build: string;
  release: string;
  /** True once the player has agreed to anonymous stats. */
  consented(): boolean;
  distinctId(): string;
  now(): number;
  send(url: string, body: string): void;
  /** Every event tracked, sent or not (the dev overlay). */
  onTrack?(name: EventName, props: Record<string, unknown>): void;
};

export type Analytics = {
  track<K extends EventName>(name: K, props: EventProps[K]): void;
  /** Send what is queued now. */
  flush(): void;
  readonly queued: number;
};

export function createAnalytics(d: AnalyticsDeps): Analytics {
  const queue: CaptureEvent[] = [];
  const url = posthogBatchUrl(d.host);
  const flush = (): void => {
    if (queue.length === 0 || d.key === undefined) return;
    d.send(url, posthogBatch(d.key, queue.splice(0)));
  };
  return {
    track(name, props) {
      d.onTrack?.(name, props);
      if (d.key === undefined || !d.consented()) return;
      queue.push({
        event: name,
        distinctId: d.distinctId(),
        properties: { ...props, build: d.build, release: d.release },
        timestamp: d.now(),
      });
      if (queue.length >= BATCH_SIZE) flush();
    },
    flush,
    get queued() {
      return queue.length;
    },
  };
}

/** Analytics that do nothing (tests, and before startup). */
export const noAnalytics: Analytics = { track: () => undefined, flush: () => undefined, queued: 0 };
