// Which analytics events a screen change means (docs/spec-analytics.md). app.ts calls this on
// every transition, so runs, results, debriefs, sign-in prompts and the shop are tracked in one
// place; the few events that are not screen changes (share, friends, shop actions, ads) are sent
// where they happen.
import { PHASES, type AnalyticsEvent } from '@one-job/shared';
import type { RunResult } from '../game/result';
import type { Action, Screen } from '../app/state';

export type TransitionInfo = {
  buildingId: string; // the week's building (dry runs)
  dryRunsBefore: number; // dry runs finished this week (shot_start)
};

/** The first phase a run never finished, as the debrief's "where it went wrong". */
export function phaseLost(r: RunResult): string | null {
  return PHASES.find((p) => r.phases[p] === null) ?? null;
}

function runEnd(r: RunResult): AnalyticsEvent {
  if (r.mode === 'rookie') {
    return { name: 'rookie_end', props: { duration_ticks: r.ticks, completed: r.escaped } };
  }
  if (r.mode === 'ranked') {
    return {
      name: 'shot_end',
      props: { score: r.score, ticks: r.ticks, clean: r.clean, caught: !r.escaped },
    };
  }
  return {
    name: 'dry_end',
    props: {
      building: r.buildingId,
      entry: r.entry,
      score: r.score,
      ticks: r.ticks,
      caught: !r.escaped,
      clean: r.clean,
      reason: r.escaped ? 'escaped' : 'caught',
    },
  };
}

export function transitionEvents(
  from: Screen,
  to: Screen,
  a: Action,
  info: TransitionInfo,
): AnalyticsEvent[] {
  const out: AnalyticsEvent[] = [];
  if (a.type === 'runEnded') out.push(runEnd(a.result));
  if (a.type === 'quitRun' && from.name === 'run') {
    out.push(
      from.mode === 'rookie'
        ? { name: 'rookie_end', props: { duration_ticks: 0, completed: false } }
        : {
            name: 'dry_end',
            props: {
              building: info.buildingId,
              entry: from.entry,
              score: 0,
              ticks: 0,
              caught: false,
              clean: false,
              reason: 'quit',
            },
          },
    );
  }
  switch (to.name) {
    case 'run':
      out.push(
        to.mode === 'rookie'
          ? { name: 'rookie_start', props: {} }
          : { name: 'dry_start', props: { building: info.buildingId, entry: to.entry } },
      );
      break;
    case 'ranked':
      if (a.type === 'shotStarted') {
        out.push({ name: 'shot_start', props: { dry_runs_before: info.dryRunsBefore } });
      }
      break;
    case 'resume':
      out.push({ name: 'shot_resume', props: {} });
      break;
    case 'results':
      out.push({ name: 'results_view', props: { mode: to.result.mode, rank: null } });
      break;
    case 'rankedResults':
      out.push({ name: 'results_view', props: { mode: 'ranked', rank: null } });
      break;
    case 'debrief':
      out.push({ name: 'debrief_view', props: { phase_lost: phaseLost(to.result) } });
      break;
    case 'rankedDebrief':
      out.push({ name: 'debrief_view', props: { phase_lost: null } });
      break;
    case 'signIn':
      out.push({
        name: 'signin_prompt',
        props: {
          trigger: to.then === 'walkIn' ? 'shot' : to.back.name === 'shop' ? 'purchase' : 'profile',
        },
      });
      break;
    case 'shop':
      out.push({
        name: 'shop_open',
        props: {
          source:
            a.type === 'checkoutReturned' ? 'checkout' : from.name === 'week' ? 'week' : 'title',
        },
      });
      break;
    default:
      break;
  }
  return out;
}
