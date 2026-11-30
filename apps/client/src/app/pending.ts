// A finished ranked run whose finish has not reached the server yet (docs/spec-client.md, Ranked
// run safety: "If offline, it stores them in localStorage and retries on next load"). It holds
// every input too, because the server refuses a finish until all the ticks are uploaded.
import { EncodedInputs, FinishRequest } from '@one-job/shared';
import { safeRemove, safeSet, type KeyValueStore } from './storage';

export const PENDING_KEY = 'onejob.pendingFinish';

export type PendingFinish = {
  runId: string;
  weekId: number;
  /** encodeInputs of every input of the run. */
  inputs: string;
  claim: FinishRequest;
};

export function savePending(store: KeyValueStore, p: PendingFinish): void {
  safeSet(store, PENDING_KEY, JSON.stringify(p));
}

export function clearPending(store: KeyValueStore, runId: string): void {
  if (loadPending(store)?.runId === runId) safeRemove(store, PENDING_KEY);
}

/** The stored record, or null if there is none or it does not parse. */
export function loadPending(store: KeyValueStore): PendingFinish | null {
  let data: unknown;
  try {
    data = JSON.parse(store.getItem(PENDING_KEY) ?? 'null') as unknown;
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const rec = data as Record<string, unknown>;
  const claim = FinishRequest.safeParse(rec.claim);
  const inputs = EncodedInputs.safeParse(rec.inputs);
  if (
    typeof rec.runId !== 'string' ||
    typeof rec.weekId !== 'number' ||
    !Number.isInteger(rec.weekId) ||
    !claim.success ||
    !inputs.success
  ) {
    return null;
  }
  return { runId: rec.runId, weekId: rec.weekId, inputs: inputs.data, claim: claim.data };
}
