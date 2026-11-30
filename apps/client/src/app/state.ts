// Screens and flow (docs/spec-client.md): a small pure state machine. transition() returns the
// next screen, or the same object when the action does not apply, so callers can skip re-renders.
//
//   Boot → (first visit) Rookie job → Results (practice) → Week
//   Boot → Title → Week → Entry select → Dry run → Dry results → Week (or Debrief → Week)
//   Week (Fri–Sun) → Sign-in gate → Walk-in → Ranked run → Ranked results → Debrief → Week
//   Boot (a shot still running on the server) → Resume → Ranked run
//   Title | Week → Profile (settings, friends) → back; Profile → Sign-in gate → Profile
//   Title | Week → Shop → back; Shop → Sign-in gate → Shop (buying needs an account)
//   Boot (back from Stripe Checkout) → Shop
import type { RankedRunInfo } from '@one-job/shared';
import type { PracticeMode } from '../game/dry-run';
import type { RunResult } from '../game/result';
import type { StoredInputs } from '../game/runner';

/** A ranked shot to play: fresh (no stored inputs) or resumed from the server's inputs. */
export type Shot = { info: RankedRunInfo; stored: StoredInputs | null };

export type Screen =
  | { name: 'boot' }
  | { name: 'title' }
  | { name: 'week' }
  | { name: 'entry' }
  | { name: 'run'; mode: PracticeMode; entry: number }
  | { name: 'results'; result: RunResult }
  | { name: 'debrief'; result: RunResult }
  | { name: 'settings'; back: MenuScreen }
  | { name: 'shop'; back: MenuScreen; checkout: CheckoutReturn | null }
  | { name: 'signIn'; back: SignInBack; then: 'walkIn' | 'back' }
  | { name: 'walkIn' }
  | { name: 'resume'; shot: Shot }
  | { name: 'ranked'; shot: Shot }
  | { name: 'rankedResults'; result: RunResult; info: RankedRunInfo }
  | { name: 'rankedDebrief'; weekId: number; back: RankedDebriefBack };

/** Screens that settings can be opened from and return to. */
export type MenuScreen = Extract<Screen, { name: 'title' | 'week' }>;
export type SignInBack = Extract<Screen, { name: 'week' | 'settings' | 'shop' }>;
/** Coming back from Stripe Checkout (?shop=success|cancel&item=…). */
export type CheckoutReturn = { status: 'success' | 'cancel'; itemId: string };
export type RankedDebriefBack = Extract<Screen, { name: 'week' | 'rankedResults' }>;

export type Action =
  | { type: 'booted'; firstVisit: boolean }
  | { type: 'play' } // title → week
  | { type: 'rookie' } // replay the rookie job from title or week
  | { type: 'dryRun' } // week → entry select
  | { type: 'pickEntry'; entry: number }
  | { type: 'runEnded'; result: RunResult }
  | { type: 'quitRun' } // pause menu (practice only)
  | { type: 'retry' } // results → the same run again
  | { type: 'debrief' }
  | { type: 'continue' } // results → week
  | { type: 'settings' }
  | { type: 'shop' } // title or week → shop
  | { type: 'checkoutReturned'; checkout: CheckoutReturn } // boot or title → shop
  | { type: 'back' } // Esc or a back button
  | { type: 'takeShot'; signedIn: boolean } // week, Fri–Sun
  | { type: 'signIn' } // profile → sign-in gate
  | { type: 'signedIn' }
  | { type: 'shotStarted'; shot: Shot } // walk-in hold confirmed and the server spent the shot
  | { type: 'shotFound'; shot: Shot } // a started shot is waiting on the server
  | { type: 'shotDebrief'; weekId: number }; // week → this week's ranked debrief

export const BOOT: Screen = { name: 'boot' };
const TITLE: MenuScreen = { name: 'title' };
const WEEK: MenuScreen = { name: 'week' };
const WALK_IN: Screen = { name: 'walkIn' };
export const ROOKIE_RUN: Screen = { name: 'run', mode: 'rookie', entry: 0 };

export function transition(s: Screen, a: Action): Screen {
  switch (s.name) {
    case 'boot':
      return a.type === 'booted' ? (a.firstVisit ? ROOKIE_RUN : TITLE) : s;
    case 'title':
      if (a.type === 'play') return WEEK;
      if (a.type === 'rookie') return ROOKIE_RUN;
      if (a.type === 'settings') return { name: 'settings', back: { name: 'title' } };
      if (a.type === 'shop') return { name: 'shop', back: TITLE, checkout: null };
      if (a.type === 'checkoutReturned') return { name: 'shop', back: TITLE, checkout: a.checkout };
      if (a.type === 'shotFound') return { name: 'resume', shot: a.shot };
      return s;
    case 'week':
      if (a.type === 'dryRun') return { name: 'entry' };
      if (a.type === 'rookie') return ROOKIE_RUN;
      if (a.type === 'settings') return { name: 'settings', back: { name: 'week' } };
      if (a.type === 'shop') return { name: 'shop', back: WEEK, checkout: null };
      if (a.type === 'back') return TITLE;
      if (a.type === 'takeShot') {
        return a.signedIn ? WALK_IN : { name: 'signIn', back: { name: 'week' }, then: 'walkIn' };
      }
      if (a.type === 'shotFound') return { name: 'resume', shot: a.shot };
      if (a.type === 'shotDebrief')
        return { name: 'rankedDebrief', weekId: a.weekId, back: { name: 'week' } };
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
      if (a.type === 'retry' && s.result.mode !== 'ranked') {
        return { name: 'run', mode: s.result.mode, entry: s.result.entry };
      }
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
      if (a.type === 'signIn') return { name: 'signIn', back: s, then: 'back' };
      return a.type === 'back' ? s.back : s;
    case 'shop':
      if (a.type === 'signIn')
        return { name: 'signIn', back: { ...s, checkout: null }, then: 'back' };
      if (a.type === 'shotFound') return { name: 'resume', shot: a.shot };
      return a.type === 'back' ? s.back : s;
    case 'signIn':
      if (a.type === 'signedIn') return s.then === 'walkIn' ? WALK_IN : s.back;
      return a.type === 'back' ? s.back : s;
    case 'walkIn':
      if (a.type === 'shotStarted') return { name: 'ranked', shot: a.shot };
      return a.type === 'back' ? WEEK : s;
    case 'resume':
      // The shot is spent: the only way is on.
      return a.type === 'shotStarted' ? { name: 'ranked', shot: a.shot } : s;
    case 'ranked':
      // No pause menu and no quitting; the result goes to the ranked results screen.
      if (a.type === 'runEnded') {
        return { name: 'rankedResults', result: a.result, info: s.shot.info };
      }
      return s;
    case 'rankedResults':
      if (a.type === 'debrief') return { name: 'rankedDebrief', weekId: s.info.weekId, back: s };
      if (a.type === 'continue' || a.type === 'back') return WEEK;
      return s;
    case 'rankedDebrief':
      if (a.type === 'continue') return WEEK;
      return a.type === 'back' ? s.back : s;
  }
}
