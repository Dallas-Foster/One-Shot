// A practice run in the browser (dry run or rookie job): the sim state, every input sent (for
// replays and practice scores later) and the last two views for interpolation. The client only
// feeds inputs and reads views.
import {
  createRun,
  getView,
  runScore,
  step,
  RunStatus,
  type Building,
  type CreateOpts,
  type RunMode,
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

/** Practice modes the client runs locally. Ranked runs go through the server runner (T17). */
export type PracticeMode = Exclude<RunMode, 'ranked'>;

export type DryRunOpts = {
  seed: number;
  entry: number;
  unlockedFloors: number;
  mode?: PracticeMode; // default 'dry'
};

export function createDryRun(b: Building, o: DryRunOpts): DryRun {
  const opts: CreateOpts = {
    seed: o.seed,
    entry: o.entry,
    unlockedFloors: o.unlockedFloors,
    mode: o.mode ?? 'dry',
  };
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
