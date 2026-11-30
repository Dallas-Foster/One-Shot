// Test doubles for the ranked runner: an in-memory server that follows the T16 rules for chunks
// (fromTick must equal lastTick), active and finish, plus a fake clock, sleep and timers. Runs
// come from the sim's golden fixtures, recorded in ranked mode with every floor open.
import type { FinishRequest, RankedRunInfo } from '@one-job/shared';
import {
  decodeInputs,
  encodeInputs,
  type Building,
  type CreateOpts,
  type ReplayResult,
} from '@one-job/sim';
import golden from '../../../packages/sim/test/fixtures/golden-runs.json';
import tiny from '../../../packages/sim/test/fixtures/tiny-building.json';
import { ApiError, type RankedApi } from '../src/app/api';
import { memoryStore } from '../src/app/storage';
import type { RankedDeps, Timers } from '../src/game/runner';

export const TINY = tiny as unknown as Building;
type Golden = { name: string; opts: CreateOpts; inputs: string; expected: ReplayResult };
export const GOLDEN = (golden.runs as Golden[])[1] as Golden; // lock-heist: escapes with loot

export function infoFor(run: Golden = GOLDEN): RankedRunInfo {
  return {
    runId: '6f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f',
    weekId: 12,
    entry: run.opts.entry,
    seed: run.opts.seed,
    unlockedFloors: run.opts.unlockedFloors,
    buildingId: TINY.id,
    buildingVersion: TINY.version,
  };
}

export function fakeServer(info: RankedRunInfo = infoFor()) {
  const s = {
    stored: [] as number[],
    status: 'started' as 'started' | 'finished' | 'voided',
    claim: null as FinishRequest | null,
    online: true,
    /** Chunks accepted but whose answer is "lost" (the client sees a network error). */
    loseNextAnswer: false,
    calls: [] as string[],
  };
  const offline = (): ApiError => new ApiError(0, 'network', 'offline');
  const api: RankedApi = {
    async chunk(runId, body) {
      s.calls.push(`chunk ${body.fromTick}+${decodeInputs(body.inputs).length}`);
      if (!s.online) throw offline();
      if (runId !== info.runId || s.status !== 'started') throw new ApiError(409, 'run_not_active');
      if (body.fromTick !== s.stored.length) throw new ApiError(409, 'out_of_order');
      s.stored.push(...decodeInputs(body.inputs));
      if (s.loseNextAnswer) {
        s.loseNextAnswer = false;
        throw offline();
      }
      return { lastTick: s.stored.length };
    },
    async active() {
      s.calls.push('active');
      if (!s.online) throw offline();
      if (s.status !== 'started') return { run: null };
      return {
        run: {
          ...info,
          inputs: encodeInputs(s.stored),
          lastTick: s.stored.length,
          startedAt: '2026-12-04T12:00:00.000Z',
        },
      };
    },
    async finish(runId, claim) {
      s.calls.push(`finish ${claim.ticks}`);
      if (!s.online) throw offline();
      if (s.status === 'voided') throw new ApiError(409, 'run_not_active');
      if (s.status === 'finished') {
        const same =
          s.claim?.score === claim.score &&
          s.claim.ticks === claim.ticks &&
          s.claim.hash === claim.hash;
        if (!same) throw new ApiError(409, 'run_not_active');
      } else if (claim.ticks > s.stored.length) {
        throw new ApiError(409, 'inputs_incomplete');
      }
      s.status = 'finished';
      s.claim = claim;
      return { runId, status: 'finished', provisionalRank: 3, crews: 40 };
    },
  };
  return { s, api };
}

export function fakeTimers() {
  const cbs = new Map<number, () => void>();
  let next = 1;
  const timers: Timers = {
    setInterval(cb) {
      cbs.set(next, cb);
      return next++;
    },
    clearInterval(id) {
      cbs.delete(id);
    },
  };
  return { timers, active: () => cbs.size, fire: () => cbs.forEach((cb) => cb()) };
}

/** Deps with a fake clock: sleeping moves the clock; `onSleep` can change the world. */
export function fakeDeps(api: RankedApi, onSleep: (n: number) => void = () => {}) {
  const clock = { now: 0, sleeps: 0 };
  const t = fakeTimers();
  const store = memoryStore();
  const deps: RankedDeps = {
    api,
    now: () => clock.now,
    sleep: async (ms) => {
      clock.now += ms;
      onSleep(++clock.sleeps);
    },
    store,
    timers: t.timers,
  };
  return { deps, clock, store, timers: t };
}

export const goldenInputs = (): number[] => decodeInputs(GOLDEN.inputs);
