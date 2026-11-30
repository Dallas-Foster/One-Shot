// Ranked input upload (docs/spec-client.md, Ranked run safety). Every UPLOAD_EVERY_MS the runner
// sends the inputs the server has not acknowledged yet, starting at its lastTick. A failed upload
// stays queued (the unacknowledged tail) and is retried with backoff while the run keeps going.
// A 409 out_of_order means the server is elsewhere: re-sync from GET /runs/ranked/active.
import type { FinishResponse } from '@one-job/shared';
import { decodeInputs, encodeInputs } from '@one-job/sim';
import { ApiError, asApiError, type RankedApi } from '../app/api';
import { clearPending, type PendingFinish } from '../app/pending';
import type { KeyValueStore } from '../app/storage';

export const UPLOAD_EVERY_MS = 2_000;
/** Most ticks in one chunk (100 s): keeps a catch-up chunk well under the server's size cap. */
export const MAX_CHUNK_TICKS = 3_000;
const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000] as const;

/** Wait before retry number `failures` (1-based). */
export function backoffMs(failures: number): number {
  return BACKOFF_MS[Math.min(Math.max(failures, 1), BACKOFF_MS.length) - 1] ?? 30_000;
}

export type UploadDeps = {
  api: RankedApi;
  now(): number;
  sleep(ms: number): Promise<void>;
  /** A request failed and will be retried (shown as "offline"). */
  onRetry?(err: ApiError): void;
};

export type Uploader = ReturnType<typeof createUploader>;

/**
 * Uploads `inputs` (the runner's live array: it grows as the run plays) from tick `acked`.
 * acked = null means the server's position is unknown, so the first flush re-syncs.
 */
export function createUploader(
  deps: UploadDeps,
  runId: string,
  inputs: readonly number[],
  acked: number | null,
) {
  let pos = acked ?? 0;
  let known = acked !== null;
  let failures = 0;
  let retryAt = 0;
  let stuck: ApiError | null = null;
  let inFlight: Promise<void> | null = null;

  function failed(err: ApiError): void {
    if (!err.retryable) {
      stuck = err;
      return;
    }
    failures++;
    retryAt = deps.now() + backoffMs(failures);
    deps.onRetry?.(err);
  }

  async function resync(): Promise<void> {
    try {
      const { run } = await deps.api.active();
      if (run === null || run.runId !== runId) {
        stuck = new ApiError(409, 'run_not_active', 'the run is no longer active');
      } else if (run.lastTick > inputs.length) {
        stuck = new ApiError(409, 'out_of_order', 'the server holds inputs this tab never sent');
      } else {
        if (run.lastTick === pos && known) failed(new ApiError(503, 'out_of_order')); // no progress
        pos = run.lastTick;
        known = true;
      }
    } catch (err) {
      failed(asApiError(err));
    }
  }

  async function send(): Promise<void> {
    if (!known) return resync();
    const from = pos;
    const to = Math.min(inputs.length, from + MAX_CHUNK_TICKS);
    try {
      const res = await deps.api.chunk(runId, {
        fromTick: from,
        inputs: encodeInputs(inputs.slice(from, to)),
      });
      pos = res.lastTick;
      failures = 0;
      retryAt = 0;
    } catch (err) {
      const e = asApiError(err);
      if (e.code === 'out_of_order') await resync();
      else failed(e);
    }
  }

  return {
    get acked(): number {
      return pos;
    },
    get stuck(): ApiError | null {
      return stuck;
    },
    /** Inputs played but not yet acknowledged. */
    get queued(): number {
      return Math.max(0, inputs.length - pos);
    },

    /** Send the next chunk if one is due (nothing in flight, not waiting out a backoff). */
    flush(): Promise<void> {
      if (inFlight !== null) return inFlight;
      if (stuck !== null || deps.now() < retryAt || (known && pos >= inputs.length)) {
        return Promise.resolve();
      }
      inFlight = send().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },

    /** Ask the server where it is (e.g. after a finish reported inputs_incomplete). */
    async resync(): Promise<void> {
      await inFlight;
      await resync();
    },

    /** Keep uploading, waiting out backoffs, until everything is acknowledged. False if stuck. */
    async drain(): Promise<boolean> {
      while (stuck === null && (!known || pos < inputs.length)) {
        const wait = retryAt - deps.now();
        if (wait > 0) await deps.sleep(wait);
        await this.flush();
      }
      return stuck === null;
    },
  };
}

export type Delivery =
  | { kind: 'sending' }
  | { kind: 'offline' }
  | { kind: 'sent'; response: FinishResponse }
  | { kind: 'failed'; error: ApiError };

const delivering = new Map<string, Promise<Delivery>>();

/**
 * Upload whatever inputs the server lacks, then post the finish claim; retry with backoff for as
 * long as the page is open while offline. The pending record is cleared once the finish lands, or
 * when the server says the run can never finish (voided, or a different claim already stored).
 * One delivery per run at a time: a second call joins the first.
 */
export function deliverFinish(
  deps: UploadDeps,
  store: KeyValueStore,
  p: PendingFinish,
  onStatus: (d: Delivery) => void,
  uploader?: Uploader,
): Promise<Delivery> {
  const running = delivering.get(p.runId);
  if (running !== undefined) return running;
  const job = deliver(deps, store, p, onStatus, uploader).finally(() => {
    delivering.delete(p.runId);
  });
  delivering.set(p.runId, job);
  return job;
}

async function deliver(
  base: UploadDeps,
  store: KeyValueStore,
  p: PendingFinish,
  onStatus: (d: Delivery) => void,
  existing?: Uploader,
): Promise<Delivery> {
  const deps: UploadDeps = {
    ...base,
    onRetry: (err) => {
      base.onRetry?.(err);
      onStatus({ kind: 'offline' });
    },
  };
  const up = existing ?? createUploader(deps, p.runId, decodeInputs(p.inputs), null);
  let failures = 0;
  const done = (d: Delivery): Delivery => {
    if (d.kind === 'sent' || (d.kind === 'failed' && d.error.code === 'run_not_active')) {
      clearPending(store, p.runId);
    }
    onStatus(d);
    return d;
  };
  for (;;) {
    onStatus({ kind: 'sending' });
    const uploaded = await up.drain();
    // Not active any more: perhaps an earlier finish landed and only its answer was lost, so try.
    if (!uploaded && up.stuck?.code !== 'run_not_active') {
      return done({ kind: 'failed', error: up.stuck ?? new ApiError(0, 'network') });
    }
    try {
      return done({ kind: 'sent', response: await deps.api.finish(p.runId, p.claim) });
    } catch (err) {
      const e = asApiError(err);
      if (e.code === 'inputs_incomplete' && uploaded) {
        await up.resync();
      } else if (e.retryable) {
        failures++;
        onStatus({ kind: 'offline' });
        await deps.sleep(backoffMs(failures));
      } else {
        return done({ kind: 'failed', error: e });
      }
    }
  }
}
