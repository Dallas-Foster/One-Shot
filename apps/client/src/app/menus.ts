// Menu screens: title, week, entry select, profile (friends + settings), the sign-in gate and the
// practice results and debrief. Each enter function renders from server data (week-data.ts) and
// re-renders itself when an answer arrives, if the player is still there.
import type { Friend, MeResponse } from '@one-job/shared';
import { debriefModel, renderDebrief } from '../ui/screens/debrief';
import { entryModel, renderEntry } from '../ui/screens/entry';
import {
  addFriendError,
  friendsModel,
  renderFriends,
  type FriendsState,
} from '../ui/screens/friends';
import { renderResults, resultsModel } from '../ui/screens/results';
import { renderSettings, settingsModel } from '../ui/screens/settings';
import {
  renderSignIn,
  signInError,
  signInModel,
  type SignInPurpose,
  type SignInState,
} from '../ui/screens/sign-in';
import { renderTitle, titleModel } from '../ui/screens/title';
import { renderWeek, weekModel } from '../ui/screens/week';
import { asApiError } from './api';
import type { AppCtx } from './context';
import { loadPending } from './pending';
import { dryFloors } from './practice';
import { recoverShot } from './ranked-after';
import type { Screen } from './state';
import { loadSettings, practiceBest, saveSettings } from './storage';
import { bestOf, withPending } from './week-data';

export function enterTitle(ctx: AppCtx, id: number): void {
  const render = (): void =>
    renderTitle(ctx.dom.screen, titleModel(ctx.lastWeek()?.week ?? null), {
      play: () => ctx.dispatch({ type: 'play' }),
      profile: () => ctx.dispatch({ type: 'settings' }),
    });
  render();
  void ctx.week(true).then(() => ctx.isCurrent(id) && render());
}

export function enterWeek(ctx: AppCtx, id: number): void {
  ctx.later(id, ctx.week(true), (wb) => {
    const shot = withPending(wb.shot, loadPending(ctx.store));
    const view = {
      info: wb.week,
      global: wb.global,
      friends: wb.friends,
      shot,
      signedIn: ctx.session.isMember(),
    };
    const best = bestOf(practiceBest(ctx.store, wb.building.id), wb.friends);
    renderWeek(ctx.dom.screen, weekModel(wb.building, view, ctx.now(), best), {
      dryRun: () => ctx.dispatch({ type: 'dryRun' }),
      takeShot: () => ctx.dispatch({ type: 'takeShot', signedIn: ctx.session.isMember() }),
      resumeShot: () => void recoverShot(ctx, () => ctx.isCurrent(id) && enterWeek(ctx, id)),
      debrief: () =>
        wb.week.number !== null && ctx.dispatch({ type: 'shotDebrief', weekId: wb.week.number }),
      rookie: () => ctx.dispatch({ type: 'rookie' }),
      profile: () => ctx.dispatch({ type: 'settings' }),
      back: () => ctx.dispatch({ type: 'back' }),
    });
  });
}

export function enterEntry(ctx: AppCtx, id: number): void {
  ctx.later(id, ctx.week(), (wb) =>
    renderEntry(ctx.dom.screen, entryModel(wb.building, dryFloors(ctx, wb)), {
      pick: (entry) => ctx.dispatch({ type: 'pickEntry', entry }),
      back: () => ctx.dispatch({ type: 'back' }),
    }),
  );
}

/** Profile waits for the session (it may still be starting) so it knows the friend code. */
export function enterProfile(ctx: AppCtx, id: number): void {
  ctx.later(id, ctx.session.ready(), (me) => showProfile(ctx, id, me));
}

function showProfile(ctx: AppCtx, id: number, me: MeResponse | null): void {
  const state: FriendsState = {
    online: me !== null,
    signedIn: me !== null && me.kind !== 'guest',
    code: me?.friendCode ?? null,
    friends: null,
    status: '',
    error: false,
  };
  const render = (): void => {
    if (!ctx.isCurrent(id)) return;
    const friends = renderFriends(friendsModel(state), {
      add: (code) => add(code),
      signIn: () => ctx.dispatch({ type: 'signIn' }),
    });
    renderSettings(
      ctx.dom.screen,
      settingsModel(loadSettings(ctx.store)),
      {
        change: (next) => saveSettings(ctx.store, next),
        back: () => ctx.dispatch({ type: 'back' }),
      },
      friends,
    );
  };
  const load = (): void => {
    ctx.api.friends().then(
      (r) => {
        state.friends = r.friends;
        render();
      },
      () => {
        state.friends = [];
        state.status = 'Could not load your friends.';
        state.error = true;
        render();
      },
    );
  };
  const add = (code: string): void => {
    state.status = 'Adding…';
    state.error = false;
    render();
    ctx.api.addFriend(code).then(
      (r) => {
        state.status = r.added
          ? `Added ${r.friend.displayName}.`
          : `${r.friend.displayName} is already a friend.`;
        state.friends = mergeFriend(state.friends, r.friend);
        render();
      },
      (err: unknown) => {
        state.status = addFriendError(asApiError(err).code);
        state.error = true;
        render();
      },
    );
  };
  render();
  if (state.signedIn) load();
}

function mergeFriend(list: Friend[] | null, f: Friend): Friend[] {
  const rest = (list ?? []).filter((x) => x.friendCode !== f.friendCode);
  return [...rest, f].sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export function enterSignIn(ctx: AppCtx, s: Extract<Screen, { name: 'signIn' }>, id: number): void {
  const purpose: SignInPurpose = s.then === 'walkIn' ? 'shot' : 'friends';
  let state: SignInState = { kind: 'idle' };
  let email = '';
  const render = (): void => {
    if (!ctx.isCurrent(id)) return;
    renderSignIn(ctx.dom.screen, signInModel(purpose, state), email, {
      send: (value) => {
        email = value;
        state = { kind: 'sending' };
        render();
        ctx.session.startMagic(value).then(
          () => {
            state = { kind: 'sent', email: value };
            render();
          },
          (err: unknown) => {
            state = { kind: 'error', message: signInError(asApiError(err).code) };
            render();
          },
        );
      },
      back: () => ctx.dispatch({ type: 'back' }),
    });
  };
  render();
}

export function enterResults(ctx: AppCtx, s: Extract<Screen, { name: 'results' }>): void {
  const r = s.result;
  renderResults(
    ctx.dom.screen,
    resultsModel(r, ctx.prevBests.get(r) ?? null, ctx.dryRanks.get(r) ?? ''),
    {
      retry: () => ctx.dispatch({ type: 'retry' }),
      debrief: () => ctx.dispatch({ type: 'debrief' }),
      continue: () => ctx.dispatch({ type: 'continue' }),
    },
  );
}

export function enterDebrief(ctx: AppCtx, s: Extract<Screen, { name: 'debrief' }>): void {
  renderDebrief(ctx.dom.screen, debriefModel(s.result), {
    back: () => ctx.dispatch({ type: 'back' }),
    continue: () => ctx.dispatch({ type: 'continue' }),
  });
}
