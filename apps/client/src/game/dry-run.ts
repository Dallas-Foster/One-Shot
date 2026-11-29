// A dry run in the browser: the sim state, every input sent (for replays and practice scores
// later) and the last two views for interpolation. The client only feeds inputs and reads views.
import {
  createRun,
  getView,
  runScore,
  step,
  RunStatus,
  type Building,
  type CreateOpts,
  type RunState,
  type RunView,
  type SimEvent,
} from '@one-job/sim';

export type DryRun = {
  readonly opts: CreateOpts;
  readonly state: RunState;
  readonly inputs: number[];
  prev: RunView;
  cur: RunView;
};

export type DryRunOpts = { seed: number; entry: number; unlockedFloors: number };

export function createDryRun(b: Building, o: DryRunOpts): DryRun {
  const opts: CreateOpts = { ...o, mode: 'dry' };
  const state = createRun(b, opts);
  const view = getView(state);
  return { opts, state, inputs: [], prev: view, cur: view };
}

export function isOver(r: DryRun): boolean {
  return r.state.status !== RunStatus.Running;
}

/** Run one tick with a packed input. Does nothing once the run has ended. */
export function tickDryRun(r: DryRun, input: number): SimEvent[] {
  if (isOver(r)) return [];
  r.inputs.push(input);
  const events = step(r.state, input);
  r.prev = r.cur;
  r.cur = getView(r.state);
  return events;
}

/** Score in thousands of dollars (0 while running). */
export function dryRunScore(r: DryRun): number {
  return runScore(r.state);
}
