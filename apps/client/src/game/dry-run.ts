// One run's sim session in the browser (rookie job, dry run, or a ranked shot via runner.ts): the
// sim state, every input sent (dry-run submissions and ranked uploads) and the last two views for
// interpolation. The client only feeds inputs and reads views.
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

/** Practice modes: played locally, nothing at stake. */
export type PracticeMode = Exclude<RunMode, 'ranked'>;

export type DryRunOpts = {
  seed: number;
  entry: number;
  unlockedFloors: number;
  mode?: RunMode; // default 'dry'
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
