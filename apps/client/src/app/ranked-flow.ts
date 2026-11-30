// The ranked shot from the client's side (docs/spec-client.md, Ranked run safety): walk-in →
// POST /runs/ranked/start (the shot is spent) → the run, uploading inputs as it goes. Results,
// debrief and recovery on load are in ranked-after.ts.
import type { RankedRunInfo } from '@one-job/shared';
import type { Building } from '@one-job/sim';
import { resultOf } from '../game/result';
import { createRankedRunner } from '../game/runner';
import { renderResume, resumeModel } from '../ui/screens/resume';
import { counterText, renderWalkIn, walkInModel } from '../ui/screens/walk-in';
import { asApiError, type ApiError } from './api';
import { runHooks, type AppCtx, type Cleanup } from './context';
import { startRunApp } from './game-app';
import type { Shot } from './state';
import { weekInfo } from './week-data';

export const COUNTER_POLL_MS = 5_000;

export function startError(e: ApiError): string {
  switch (e.code) {
    case 'shot_taken':
      return 'You have already taken your shot this week.';
    case 'ranked_closed':
      return 'The ranked window is closed.';
    case 'forbidden':
    case 'unauthorized':
      return 'Sign in first.';
    case 'network':
      return 'Cannot reach the server. Your shot is not spent; try again.';
    default:
      return 'Could not start your shot. Try again.';
  }
}

export function enterWalkIn(ctx: AppCtx, id: number): Cleanup {
  let poll: number | null = null;
  let dispose: Cleanup = () => {};
  ctx.later(id, ctx.week(true), (wb) => {
    if (wb.week.number === null) throw new Error(wb.week.note ?? 'offline');
    const handle = renderWalkIn(
      ctx.dom.screen,
      walkInModel(wb.building, ctx.maskId()),
      counterText(wb.week),
      {
        confirm(entry) {
          handle.setStatus('Going in…', { locked: true });
          startShot(ctx, entry).then(
            (shot) => ctx.dispatch({ type: 'shotStarted', shot }),
            (err: unknown) => {
              const e = asApiError(err);
              handle.setStatus(startError(e), { error: true, locked: e.code === 'shot_taken' });
            },
          );
        },
        back: () => ctx.dispatch({ type: 'back' }),
      },
    );
    dispose = handle.dispose;
    poll = ctx.timers.setInterval(() => {
      ctx.api.weekCurrent().then(
        (w) => ctx.isCurrent(id) && handle.setCounter(counterText(weekInfo(w))),
        () => {},
      );
    }, COUNTER_POLL_MS);
  });
  return () => {
    if (poll !== null) ctx.timers.clearInterval(poll);
    dispose();
  };
}

/** POST /runs/ranked/start. If the answer is lost, the server may have spent the shot: ask. */
async function startShot(ctx: AppCtx, entry: number): Promise<Shot> {
  try {
    return { info: await ctx.api.rankedStart(entry), stored: null };
  } catch (err) {
    const e = asApiError(err);
    if (!e.retryable) throw e;
    const { run } = await ctx.api.active().catch(() => ({ run: null }));
    if (run === null) throw e;
    return { info: run, stored: { inputs: run.inputs, lastTick: run.lastTick } };
  }
}

export function enterResume(ctx: AppCtx, shot: Shot): void {
  renderResume(ctx.dom.screen, resumeModel(shot.stored?.lastTick ?? 0), {
    resume: () => ctx.dispatch({ type: 'shotStarted', shot }),
  });
}

/** The building a ranked run plays: GET /building during the window serves it whole. */
async function rankedBuilding(ctx: AppCtx, info: RankedRunInfo): Promise<Building> {
  const res = await ctx.api.building(info.weekId);
  const b: Building = res.building;
  if (b.id !== info.buildingId || b.version !== info.buildingVersion) {
    throw new Error('the building changed; reload the page');
  }
  if (res.unlockedFloors < info.unlockedFloors) throw new Error('the building is not fully open');
  return b;
}

export function enterRankedRun(ctx: AppCtx, shot: Shot, id: number): void {
  const work = rankedBuilding(ctx, shot.info).then(async (b) => ({ b, a: await ctx.assets(b.id) }));
  ctx.later(id, work, ({ b, a }) => {
    ctx.ranked?.dispose();
    const runner = createRankedRunner(
      b,
      shot.info,
      { ...ctx.uploadDeps, store: ctx.store, timers: ctx.timers },
      shot.stored,
    );
    ctx.ranked = runner;
    const ended = resultOf(runner.run);
    if (ended !== null) {
      // Every stored input was played already: straight to the results.
      ctx.dispatch({ type: 'runEnded', result: ended });
      return;
    }
    ctx.showRun(() =>
      startRunApp(ctx.dom, b, a, {
        ...runHooks(ctx),
        runner,
        maskId: ctx.maskId(),
        cameraCones: ctx.opts.cameraCones,
        revealCode: false,
        zoom: ctx.opts.zoom,
        onEnd: (result) => ctx.dispatch({ type: 'runEnded', result }),
      }),
    );
  });
}
