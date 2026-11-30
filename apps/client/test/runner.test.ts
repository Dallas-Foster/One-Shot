// T17: ranked runner (docs/spec-client.md, Ranked run safety): chunk upload with a retry queue,
// resume by replaying stored inputs, finish saved on the device and delivered, offline retry.
import { describe, expect, it } from 'vitest';
import { hash, replay } from '@one-job/sim';
import { loadPending, savePending, PENDING_KEY } from '../src/app/pending';
import { memoryStore } from '../src/app/storage';
import {
  createPracticeRunner,
  createRankedRunner,
  pendingOf,
  rankedOpts,
} from '../src/game/runner';
import {
  MAX_CHUNK_TICKS,
  UPLOAD_EVERY_MS,
  backoffMs,
  createUploader,
  deliverFinish,
  type Delivery,
} from '../src/game/uploader';
import { building1 } from './helpers';
import { GOLDEN, TINY, fakeDeps, fakeServer, goldenInputs, infoFor } from './ranked-fakes';

/** A finished shot's pending record, as a previous page load would have saved it. */
function savedFinish() {
  const done = createPracticeRunner(TINY, rankedOpts(infoFor()));
  goldenInputs().forEach((i) => done.tick(i));
  const store = memoryStore();
  savePending(store, pendingOf(infoFor(), done.run));
  return store;
}

const settle = () => new Promise((r) => setImmediate(r));

describe('uploader', () => {
  it('sends the unacknowledged inputs from the server lastTick, in order', async () => {
    const { s, api } = fakeServer();
    const { deps } = fakeDeps(api);
    const inputs: number[] = [];
    const up = createUploader(deps, infoFor().runId, inputs, 0);
    await up.flush(); // nothing yet
    inputs.push(...goldenInputs().slice(0, 60));
    await up.flush();
    inputs.push(...goldenInputs().slice(60, 120));
    await up.flush();
    expect(s.calls).toEqual(['chunk 0+60', 'chunk 60+60']);
    expect(up.acked).toBe(120);
    expect(s.stored).toEqual(goldenInputs().slice(0, 120));
  });

  it('queues failed uploads and retries them with backoff while the run keeps going', async () => {
    const { s, api } = fakeServer();
    const { deps, clock } = fakeDeps(api);
    const inputs = goldenInputs().slice(0, 60);
    const up = createUploader(deps, infoFor().runId, inputs, 0);
    s.online = false;
    await up.flush();
    expect(up.acked).toBe(0);
    inputs.push(...goldenInputs().slice(60, 120)); // still playing
    await up.flush(); // inside the backoff: nothing sent
    expect(s.calls).toEqual(['chunk 0+60']);
    s.online = true;
    clock.now += backoffMs(1);
    await up.flush(); // the queued and the new inputs go as one chunk
    expect(s.calls).toEqual(['chunk 0+60', 'chunk 0+120']);
    expect(up.acked).toBe(120);
    expect(up.queued).toBe(0);
  });

  it('backs off 1 s, 2 s, 4 s … up to 30 s', () => {
    expect([1, 2, 3, 4, 5, 6, 9].map(backoffMs)).toEqual([1e3, 2e3, 4e3, 8e3, 16e3, 30e3, 30e3]);
  });

  it('re-syncs from /active after out_of_order (an answer lost after the server stored it)', async () => {
    const { s, api } = fakeServer();
    const { deps, clock } = fakeDeps(api);
    const inputs = goldenInputs().slice(0, 60);
    const up = createUploader(deps, infoFor().runId, inputs, 0);
    s.loseNextAnswer = true;
    await up.flush(); // stored, but the client never heard
    clock.now += backoffMs(1);
    inputs.push(...goldenInputs().slice(60, 90));
    await up.flush(); // fromTick 0 again → out_of_order → active says 60
    expect(up.acked).toBe(60);
    await up.flush();
    expect(s.stored).toEqual(goldenInputs().slice(0, 90));
    expect(s.calls).toEqual(['chunk 0+60', 'chunk 0+90', 'active', 'chunk 60+30']);
  });

  it('caps one chunk at MAX_CHUNK_TICKS', async () => {
    const { s, api } = fakeServer();
    const { deps } = fakeDeps(api);
    const inputs = new Array<number>(MAX_CHUNK_TICKS + 10).fill(0);
    const up = createUploader(deps, infoFor().runId, inputs, 0);
    expect(await up.drain()).toBe(true);
    expect(s.calls).toEqual([`chunk 0+${MAX_CHUNK_TICKS}`, `chunk ${MAX_CHUNK_TICKS}+10`]);
  });
});

describe('ranked runner', () => {
  it('plays a shot, uploads every 2 s, saves the finish first, then delivers the exact claim', async () => {
    const { s, api } = fakeServer();
    const { deps, store, timers } = fakeDeps(api);
    const r = createRankedRunner(TINY, infoFor(), deps);
    expect(r.canPause).toBe(false);
    expect(timers.active()).toBe(1);
    const statuses: Delivery['kind'][] = [];
    r.onStatus((d) => statuses.push(d.kind));
    const inputs = goldenInputs();
    for (let i = 0; i < inputs.length && r.delivery === null; i++) {
      r.tick(inputs[i] ?? 0);
      if (i % 60 === 59) {
        timers.fire(); // the 2-second timer: UPLOAD_EVERY_MS of play
        await settle();
      }
    }
    expect(UPLOAD_EVERY_MS).toBe(2_000);
    expect(timers.active()).toBe(0); // the upload timer stops at the end
    // The finish is on the device before any delivery answer arrives.
    expect(loadPending(store)?.claim).toEqual({
      score: GOLDEN.expected.score,
      ticks: GOLDEN.expected.ticks,
      hash: GOLDEN.expected.finalHash,
    });
    const d = await r.delivery;
    expect(d).toEqual({
      kind: 'sent',
      response: { runId: infoFor().runId, status: 'finished', provisionalRank: 3, crews: 40 },
    });
    expect(statuses.at(-1)).toBe('sent');
    expect(s.claim?.hash).toBe(GOLDEN.expected.finalHash);
    expect(s.stored).toEqual(inputs.slice(0, GOLDEN.expected.ticks));
    expect(store.getItem(PENDING_KEY)).toBeNull();
    // What the server stored replays to the claim (what validation checks).
    const check = replay(TINY, GOLDEN.opts, pendingOf(infoFor(), r.run).inputs);
    expect(check.finalHash).toBe(GOLDEN.expected.finalHash);
  });

  it('resumes by replaying the stored inputs instantly and continues from that tick', async () => {
    const { s, api } = fakeServer();
    const inputs = goldenInputs();
    s.stored = inputs.slice(0, 300);
    const live = createPracticeRunner(TINY, { ...GOLDEN.opts });
    inputs.slice(0, 300).forEach((i) => live.tick(i));

    const { deps } = fakeDeps(api);
    const { run } = await api.active();
    const r = createRankedRunner(TINY, infoFor(), deps, {
      inputs: run?.inputs ?? '',
      lastTick: run?.lastTick ?? 0,
    });
    expect(r.resumedAt).toBe(300);
    expect(r.run.state.tick).toBe(300);
    expect(hash(r.run.state)).toBe(hash(live.run.state));
    expect(r.run.prev).toBe(r.run.cur);
    expect(r.uploader.acked).toBe(300);
    for (const input of inputs.slice(300)) {
      if (r.delivery !== null) break;
      r.tick(input);
    }
    expect((await r.delivery)?.kind).toBe('sent');
    expect(s.claim?.hash).toBe(GOLDEN.expected.finalHash);
    expect(s.calls[0]).toBe('active');
    expect(s.calls[1]).toBe(`chunk 300+${GOLDEN.expected.ticks - 300}`);
  });

  it('finishes at once when every stored input was already played', async () => {
    const { s, api } = fakeServer();
    s.stored = goldenInputs().slice(0, GOLDEN.expected.ticks);
    const { deps } = fakeDeps(api);
    const r = createRankedRunner(TINY, infoFor(), deps, {
      inputs: (await api.active()).run?.inputs ?? '',
      lastTick: GOLDEN.expected.ticks,
    });
    expect(r.delivery).not.toBeNull();
    expect((await r.delivery)?.kind).toBe('sent');
    expect(s.calls.filter((c) => c.startsWith('chunk'))).toEqual([]);
  });

  it('keeps the finish on the device while offline and retries until it lands', async () => {
    const { s, api } = fakeServer();
    // The connection comes back after three waits.
    const { deps, store } = fakeDeps(api, (n) => (s.online = n >= 3));
    const r = createRankedRunner(TINY, infoFor(), deps);
    const statuses: Delivery['kind'][] = [];
    r.onStatus((d) => statuses.push(d.kind));
    s.online = false;
    for (const input of goldenInputs()) {
      if (r.delivery !== null) break;
      r.tick(input);
    }
    expect(loadPending(store)).not.toBeNull();
    expect((await r.delivery)?.kind).toBe('sent');
    expect(statuses).toContain('offline');
    expect(loadPending(store)).toBeNull();
    expect(s.stored).toHaveLength(GOLDEN.expected.ticks);
  });

  it('delivers a finish saved on a previous load, uploading what the server lacks', async () => {
    const { s, api } = fakeServer();
    const inputs = goldenInputs();
    s.stored = inputs.slice(0, 600);
    const store = savedFinish();

    const { deps } = fakeDeps(api);
    const pending = loadPending(store);
    expect(pending).not.toBeNull();
    const d = await deliverFinish({ ...deps }, store, pending!, () => {});
    expect(d.kind).toBe('sent');
    expect(s.calls).toEqual([
      'active',
      `chunk 600+${GOLDEN.expected.ticks - 600}`,
      `finish ${GOLDEN.expected.ticks}`,
    ]);
    expect(loadPending(store)).toBeNull();
  });

  it('gives up for good, and forgets the finish, when the server says the run is over', async () => {
    const { s, api } = fakeServer();
    s.status = 'voided';
    const store = savedFinish();
    const d = await deliverFinish(fakeDeps(api).deps, store, loadPending(store)!, () => {});
    expect(d).toMatchObject({ kind: 'failed', error: { code: 'run_not_active' } });
    expect(loadPending(store)).toBeNull();
  });
});

describe('practice runner', () => {
  it('can pause and restart, and plays locally', () => {
    const r = createPracticeRunner(building1(), { seed: 1, entry: 0, unlockedFloors: 3 });
    expect(r.mode).toBe('dry');
    expect(r.canPause).toBe(true);
    r.tick(0);
    expect(r.run.state.tick).toBe(1);
    r.restart();
    expect(r.run.state.tick).toBe(0);
  });
});

describe('pending finish storage', () => {
  it('ignores missing or malformed records', () => {
    const store = memoryStore();
    expect(loadPending(store)).toBeNull();
    store.setItem(PENDING_KEY, '{"runId": 4}');
    expect(loadPending(store)).toBeNull();
    store.setItem(PENDING_KEY, 'not json');
    expect(loadPending(store)).toBeNull();
  });
});
