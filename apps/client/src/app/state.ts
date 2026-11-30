// Screens and flow (docs/spec-client.md): a small pure state machine. transition() returns the
// next screen, or the same object when the action does not apply, so callers can skip re-renders.
//
//   Boot → (first visit) Rookie job → Results (practice) → Week
//   Boot → Title → Week → Entry select → Dry run → Dry results → Week (or Debrief → Week)
//   Title | Week → Profile (settings) → back
// Ranked screens (sign-in gate, walk-in, ranked results, share card) arrive with T17.
import type { PracticeMode } from '../game/dry-run';
import type { RunResult } from '../game/result';

export type Screen =
  | { name: 'boot' }
  | { name: 'title' }
  | { name: 'week' }
  | { name: 'entry' }
  | { name: 'run'; mode: PracticeMode; entry: number }
  | { name: 'results'; result: RunResult }
  | { name: 'debrief'; result: RunResult }
  | { name: 'settings'; back: MenuScreen };

/** Screens that settings can be opened from and return to. */
export type MenuScreen = Extract<Screen, { name: 'title' | 'week' }>;

export type Action =
  | { type: 'booted'; firstVisit: boolean }
  | { type: 'play' } // title → week
  | { type: 'rookie' } // replay the rookie job from title or week
  | { type: 'dryRun' } // week → entry select
  | { type: 'pickEntry'; entry: number }
  | { type: 'runEnded'; result: RunResult }
  | { type: 'quitRun' } // pause menu
  | { type: 'retry' } // results → the same run again
  | { type: 'debrief' }
  | { type: 'continue' } // results → week
  | { type: 'settings' }
  | { type: 'back' }; // Esc or a back button

export const BOOT: Screen = { name: 'boot' };
const TITLE: Screen = { name: 'title' };
const WEEK: Screen = { name: 'week' };
export const ROOKIE_RUN: Screen = { name: 'run', mode: 'rookie', entry: 0 };

export function transition(s: Screen, a: Action): Screen {
  switch (s.name) {
    case 'boot':
      return a.type === 'booted' ? (a.firstVisit ? ROOKIE_RUN : TITLE) : s;
    case 'title':
      if (a.type === 'play') return WEEK;
      if (a.type === 'rookie') return ROOKIE_RUN;
      if (a.type === 'settings') return { name: 'settings', back: { name: 'title' } };
      return s;
    case 'week':
      if (a.type === 'dryRun') return { name: 'entry' };
      if (a.type === 'rookie') return ROOKIE_RUN;
      if (a.type === 'settings') return { name: 'settings', back: { name: 'week' } };
      if (a.type === 'back') return TITLE;
      return s;
    case 'entry':
      if (a.type === 'pickEntry') return { name: 'run', mode: 'dry', entry: a.entry };
      if (a.type === 'back') return WEEK;
      return s;
    case 'run':
      if (a.type === 'runEnded') return { name: 'results', result: a.result };
      if (a.type === 'quitRun') return WEEK;
      return s;
    case 'results':
      if (a.type === 'retry') return { name: 'run', mode: s.result.mode, entry: s.result.entry };
      if (a.type === 'debrief' && s.result.mode === 'dry') {
        return { name: 'debrief', result: s.result };
      }
      if (a.type === 'continue' || a.type === 'back') return WEEK;
      return s;
    case 'debrief':
      if (a.type === 'continue') return WEEK;
      if (a.type === 'back') return { name: 'results', result: s.result };
      return s;
    case 'settings':
      return a.type === 'back' ? s.back : s;
  }
}
