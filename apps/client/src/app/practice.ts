// Practice runs: the rookie job (bundled building) and dry runs (the building GET /building
// served, or the bundled one offline). A finished dry run is submitted to POST /runs/dry so it
// can reach the practice boards; the results screen shows the answer when it arrives.
import type { DryRunResponse } from '@one-job/shared';
import { encodeInputs, type Building } from '@one-job/sim';
import { ROOKIE_BUILDING } from '../game/buildings';
import type { PracticeMode } from '../game/dry-run';
import type { RunResult } from '../game/result';
import { createPracticeRunner, type Runner } from '../game/runner';
import { asApiError } from './api';
import { unlockedFloorCount } from './calendar';
import { runHooks, type AppCtx } from './context';
import { startRunApp } from './game-app';
import type { WeekBundle } from './week-data';

/** Floors a dry run may use: what the server served, else the local calendar (or ?floors=). */
export function dryFloors(ctx: AppCtx, wb: WeekBundle): number {
  const b = wb.building;
  if (wb.served !== null) return wb.served.unlockedFloors;
  const n = ctx.opts.floors ?? unlockedFloorCount(b.unlockDay, ctx.now());
  return Math.min(b.floors.length, Math.max(1, n));
}

/**
 * Dev aid (?spawn=): the building with one more entry on the given tile, and that entry's index.
 * The sim checks the tile is walkable when the run is created.
 */
export function withSpawn(
  b: Building,
  at: { floor: number; x: number; y: number },
): { building: Building; entry: number } {
  return {
    building: { ...b, entries: [...b.entries, { name: 'Dev spawn', ...at }] },
    entry: b.entries.length,
  };
}

export function enterPracticeRun(ctx: AppCtx, mode: PracticeMode, entry: number, id: number): void {
  const spawn = mode === 'dry' ? ctx.opts.spawn : null;
  const setup =
    mode === 'rookie'
      ? ctx.localBuilding(ROOKIE_BUILDING).then((b) => ({ b, wb: null }))
      : ctx.week().then((wb) => {
          if (spawn === null) return { b: wb.building, wb };
          const s = withSpawn(wb.building, spawn);
          entry = s.entry;
          return { b: s.building, wb: null }; // a spawned run is never submitted
        });
  const work = setup.then(async (s) => ({ ...s, a: await ctx.assets(s.b.id) }));
  ctx.later(id, work, ({ b, wb, a }) => {
    const runner = createPracticeRunner(b, {
      seed: ctx.opts.seed,
      entry,
      unlockedFloors: wb === null ? b.floors.length : dryFloors(ctx, wb),
      mode,
    });
    ctx.practice = { runner, week: wb };
    // Scout Cam (a rewarded ad on entry select) shows every camera cone for this one dry run.
    const scoutCam = ctx.ads.takeScoutCam(mode);
    ctx.showRun(() =>
      startRunApp(ctx.dom, b, a, {
        ...runHooks(ctx),
        runner,
        maskId: ctx.maskId(),
        cameraCones: scoutCam ? 'full' : ctx.opts.cameraCones,
        zoom: ctx.opts.zoom,
        guide: mode === 'rookie',
        quitLabel: mode === 'rookie' ? 'Skip rookie job' : 'Quit to week',
        onEnd: (result) => ctx.dispatch({ type: 'runEnded', result }),
        onQuit: () => ctx.dispatch({ type: 'quitRun' }),
      }),
    );
  });
}

export function practiceLine(res: DryRunResponse): string {
  const board = res.improved
    ? `On the practice board at #${res.rank}`
    : `Practice board: your best is #${res.rank}`;
  return res.lootEarned > 0 ? `${board} · +${res.lootEarned} Loot` : board;
}

export function practiceError(code: string): string {
  if (code === 'week_closed') return 'Practice for this week has closed';
  if (code === 'claim_mismatch') return 'The server could not confirm this run';
  if (code === 'network') return 'Offline: this run stays on this device';
  return 'Could not reach the practice board';
}

/** Send a finished dry run to the practice board; `done` runs when the answer is in. */
export function submitDryRun(
  ctx: AppCtx,
  runner: Runner,
  wb: WeekBundle | null,
  result: RunResult,
  done: () => void,
): void {
  const served = wb?.served ?? null;
  if (served === null || result.mode !== 'dry' || runner.run.inputs.length === 0) return;
  const run = runner.run;
  ctx.api
    .dryRun({
      weekId: served.weekId,
      entry: run.opts.entry,
      seed: run.opts.seed,
      unlockedFloors: served.unlockedFloors,
      getawayOpen: served.getawayOpen,
      score: result.score,
      ticks: result.ticks,
      inputs: encodeInputs(run.inputs),
    })
    .then(
      (res) => {
        ctx.dryRanks.set(result, practiceLine(res));
        if (res.lootEarned > 0) void ctx.session.refresh(); // the new Loot balance
      },
      (err: unknown) => ctx.dryRanks.set(result, practiceError(asApiError(err).code)),
    )
    .finally(done);
}
