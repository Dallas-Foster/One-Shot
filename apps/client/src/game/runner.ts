// Runners drive one run's sim session for the game screen (app/game-app.ts). The client only
// sends inputs and reads views; outcomes come from the sim, and ranked outcomes are re-simulated
// by the server.
// - Practice (rookie job, dry run): local only, pausable, restartable.
// - Ranked: the shot was spent by POST /runs/ranked/start. Inputs upload every 2 s with a retry
//   queue; a resumed run first replays the server's stored inputs instantly and carries on from
//   that tick; at the end the claim is saved on the device, then delivered (pending.ts).
import type { RankedRunInfo } from '@one-job/shared';
import {
  decodeInputs,
  encodeInputs,
  hash,
  runScore,
  type Building,
  type RunMode,
  type SimEvent,
} from '@one-job/sim';
import { savePending, type PendingFinish } from '../app/pending';
import type { KeyValueStore } from '../app/storage';
import { createDryRun, isOver, tickDryRun, type DryRun, type DryRunOpts } from './dry-run';
import {
  UPLOAD_EVERY_MS,
  createUploader,
  deliverFinish,
  type Delivery,
  type UploadDeps,
  type Uploader,
} from './uploader';

export interface Runner {
  readonly mode: RunMode;
  /** The current session (a restart replaces it). */
  readonly run: DryRun;
  /** Practice runs pause on Esc or a hidden tab; ranked runs have no pause menu. */
  readonly canPause: boolean;
  tick(input: number): SimEvent[];
  /** Practice only: start the same run again. */
  restart(): void;
  /** Stop timers. A ranked finish already under way still completes. */
  dispose(): void;
}

export function createPracticeRunner(b: Building, opts: DryRunOpts): Runner {
  let run = createDryRun(b, opts);
  return {
    mode: opts.mode ?? 'dry',
    get run() {
      return run;
    },
    canPause: true,
    tick: (input) => tickDryRun(run, input),
    restart() {
      run = createDryRun(b, opts);
    },
    dispose() {},
  };
}

export type Timers = {
  setInterval(cb: () => void, ms: number): number;
  clearInterval(id: number): void;
};

export type RankedDeps = UploadDeps & { store: KeyValueStore; timers: Timers };

/** Inputs the server already holds for a run being resumed (GET /runs/ranked/active). */
export type StoredInputs = { inputs: string; lastTick: number };

export interface RankedRunner extends Runner {
  readonly info: RankedRunInfo;
  readonly uploader: Uploader;
  /** Ticks replayed from the server on resume (0 for a fresh shot). */
  readonly resumedAt: number;
  /** The finish delivery, once the run has ended (null while it is still going). */
  readonly delivery: Promise<Delivery> | null;
  /** Latest delivery state, and a listener for changes. */
  readonly status: Delivery | null;
  onStatus(cb: (d: Delivery) => void): () => void;
}

export function rankedOpts(info: RankedRunInfo): DryRunOpts {
  return {
    seed: info.seed,
    entry: info.entry,
    unlockedFloors: info.unlockedFloors,
    mode: 'ranked',
  };
}

/** The claim and inputs to deliver once a ranked run has ended. */
export function pendingOf(info: RankedRunInfo, run: DryRun): PendingFinish {
  return {
    runId: info.runId,
    weekId: info.weekId,
    inputs: encodeInputs(run.inputs),
    claim: { score: runScore(run.state), ticks: run.state.tick, hash: hash(run.state) },
  };
}

export function createRankedRunner(
  b: Building,
  info: RankedRunInfo,
  deps: RankedDeps,
  stored: StoredInputs | null = null,
): RankedRunner {
  const run = createDryRun(b, rankedOpts(info));
  if (stored !== null) {
    for (const input of decodeInputs(stored.inputs)) {
      if (isOver(run)) break;
      tickDryRun(run, input);
    }
    run.prev = run.cur; // no interpolation across the jump
  }
  const resumedAt = run.inputs.length;
  const listeners = new Set<(d: Delivery) => void>();
  let status: Delivery | null = null;
  let delivery: Promise<Delivery> | null = null;
  const setStatus = (d: Delivery): void => {
    status = d;
    listeners.forEach((cb) => cb(d));
  };

  const uploader = createUploader(
    {
      ...deps,
      onRetry(e) {
        deps.onRetry?.(e);
        if (delivery !== null) setStatus({ kind: 'offline' }); // retrying the final upload
      },
    },
    info.runId,
    run.inputs,
    stored === null ? 0 : Math.min(stored.lastTick, resumedAt),
  );
  let timer: number | null = deps.timers.setInterval(() => void uploader.flush(), UPLOAD_EVERY_MS);
  const stopTimer = (): void => {
    if (timer !== null) deps.timers.clearInterval(timer);
    timer = null;
  };

  function ended(): void {
    stopTimer();
    const p = pendingOf(info, run);
    savePending(deps.store, p); // first, so a crash or closed tab still retries on next load
    delivery = deliverFinish(deps, deps.store, p, setStatus, uploader);
  }
  if (isOver(run)) ended();

  return {
    mode: 'ranked',
    run,
    info,
    uploader,
    resumedAt,
    canPause: false,
    get delivery() {
      return delivery;
    },
    get status() {
      return status;
    },
    onStatus(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    tick(input) {
      if (isOver(run)) return [];
      const events = tickDryRun(run, input);
      if (isOver(run)) ended();
      return events;
    },
    restart() {},
    dispose: stopTimer,
  };
}
