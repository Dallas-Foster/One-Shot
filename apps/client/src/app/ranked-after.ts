// After the shot: ranked results (finish delivery, provisional rank, share card), the debrief
// from GET /results/:weekId/me, and recovery on load (an unsent finish is delivered; a started
// shot is offered for resume). No ads anywhere here (CLAUDE.md rule 6).
import { phaseTicks, type ActiveRunResponse, type ResultsResponse } from '@one-job/shared';
import type { RunResult } from '../game/result';
import { deliverFinish, type Delivery } from '../game/uploader';
import { rankedDebriefModel, renderDebrief } from '../ui/screens/debrief';
import { rankedResultsModel, renderRankedResults } from '../ui/screens/ranked-results';
import { copyText, shareCard } from '../ui/share';
import type { AppCtx, Cleanup } from './context';
import { loadPending } from './pending';
import type { Screen, Shot } from './state';

const RESULTS_POLL_MS = 2_000;
const RESULTS_POLLS = 6;

export const COPIED = 'Copied. Paste it anywhere.';
export const COPY_FAILED = 'Could not copy. Select the card text and copy it.';

type ResultsScreen = Extract<Screen, { name: 'rankedResults' }>;
type DebriefScreen = Extract<Screen, { name: 'rankedDebrief' }>;

export function enterRankedResults(ctx: AppCtx, s: ResultsScreen, id: number): Cleanup {
  const runner = ctx.ranked?.info.runId === s.info.runId ? ctx.ranked : null;
  let delivery: Delivery | null = runner?.status ?? null;
  let res: ResultsResponse | null = null;
  let copied: string | null = null;
  let polls = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const render = (): void => {
    if (!ctx.isCurrent(id)) return;
    const m = rankedResultsModel(s.result, s.info.weekId, delivery, res);
    renderRankedResults(
      ctx.dom.screen,
      m,
      {
        share: () => {
          if (m.share === null) return;
          ctx.telemetry.analytics.track('share_click', {
            source: 'results',
            score: s.result.score,
          });
          void copyText(m.share).then((ok) => {
            copied = ok ? COPIED : COPY_FAILED;
            render();
          });
        },
        debrief: () => ctx.dispatch({ type: 'debrief' }),
        continue: () => ctx.dispatch({ type: 'continue' }),
      },
      copied,
    );
  };
  // Validation takes well under a second; poll briefly so the verified rank shows here.
  const fetchResults = (): void => {
    ctx.api.results(s.info.weekId).then(
      (r) => {
        res = r;
        render();
        if (r.status === 'finished' && ++polls < RESULTS_POLLS && ctx.isCurrent(id)) {
          timer = setTimeout(fetchResults, RESULTS_POLL_MS);
        }
      },
      () => {},
    );
  };
  const off = runner?.onStatus((d) => {
    delivery = d;
    render();
    if (d.kind === 'sent') fetchResults();
  });
  if (delivery?.kind === 'sent') fetchResults();
  render();
  return () => {
    off?.();
    if (timer !== null) clearTimeout(timer);
  };
}

/** The share card for a shot from GET /results, once the rank is known. */
export function shotShare(res: ResultsResponse, local: RunResult | null): string | null {
  const v = res.result;
  const rank = v?.rank ?? res.provisionalRank;
  if (rank === null) return null;
  const common = { week: res.weekId, medians: res.medians, rank, of: res.crews };
  if (v !== null) {
    return shareCard({
      ...common,
      score: v.score,
      escaped: !v.caught,
      clean: v.clean,
      phases: phaseTicks(v.splits),
      leftInVault: v.splits.leftInVault,
    });
  }
  if (local === null) return null;
  return shareCard({
    ...common,
    score: local.score,
    escaped: local.escaped,
    clean: local.clean,
    phases: local.phases,
    leftInVault: local.leftInVault,
  });
}

export function enterRankedDebrief(ctx: AppCtx, s: DebriefScreen, id: number): void {
  const local = s.back.name === 'rankedResults' ? s.back.result : null;
  ctx.later(id, ctx.api.results(s.weekId), (res) => {
    const share = shotShare(res, local);
    const render = (note: string | null): void => {
      if (!ctx.isCurrent(id)) return;
      const m = rankedDebriefModel(res, local);
      renderDebrief(ctx.dom.screen, note === null ? m : { ...m, foot: note }, {
        back: () => ctx.dispatch({ type: 'back' }),
        continue: () => ctx.dispatch({ type: 'continue' }),
        ...(share === null
          ? {}
          : {
              share: () => {
                ctx.telemetry.analytics.track('share_click', {
                  source: 'debrief',
                  score: res.result?.score ?? local?.score ?? 0,
                });
                void copyText(share).then((ok) => render(ok ? COPIED : COPY_FAILED));
              },
            }),
      });
    };
    render(null);
  });
}

export function shotOf(run: NonNullable<ActiveRunResponse['run']>): Shot {
  const { runId, weekId, entry, seed, unlockedFloors, buildingId, buildingVersion } = run;
  return {
    info: { runId, weekId, entry, seed, unlockedFloors, buildingId, buildingVersion },
    stored: { inputs: run.inputs, lastTick: run.lastTick },
  };
}

/**
 * Deliver a finish saved on this device, else look for a started shot on the server and offer to
 * resume it. A shot with an unsent finish is never resumed: that would replay it from an earlier
 * tick. `onDelivered` runs once a saved finish has landed.
 */
export async function recoverShot(ctx: AppCtx, onDelivered: () => void): Promise<void> {
  if (!ctx.session.isMember()) return;
  const pending = loadPending(ctx.store);
  if (pending !== null) {
    const d = await deliverFinish(ctx.uploadDeps, ctx.store, pending, () => {});
    if (d.kind === 'sent') onDelivered();
    return;
  }
  const { run } = await ctx.api.active().catch(() => ({ run: null }));
  if (run !== null) ctx.dispatch({ type: 'shotFound', shot: shotOf(run) });
}
