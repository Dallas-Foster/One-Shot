// Menu screens: title, week, entry select, profile (friends + settings) and the practice results
// and debrief (the sign-in gate is in sign-in-flow.ts). Each enter function renders from server data (week-data.ts) and
// re-renders itself when an answer arrives, if the player is still there.
import type { Friend, MeResponse } from '@one-job/shared';
import { debriefModel, renderDebrief } from '../ui/screens/debrief';
import { entryModel, renderEntry, type ScoutCam } from '../ui/screens/entry';
import {
  addFriendError,
  friendsModel,
  renderFriends,
  type FriendsState,
} from '../ui/screens/friends';
import { renderResults, resultsModel } from '../ui/screens/results';
import { nameEditorModel, nameInputProblem, renderNameEditor } from '../ui/screens/name-editor';
import { renderSettings, settingsModel } from '../ui/screens/settings';
import { renderTitle, titleModel } from '../ui/screens/title';
import { renderWeek, weekModel, type WeekActions } from '../ui/screens/week';
import { h } from '../ui/screens/dom';
import { asApiError } from './api';
import type { AppCtx } from './context';
import { offerLootBonus, watchLootBonus } from './loot-bonus';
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
      shop: () => ctx.dispatch({ type: 'shop' }),
      profile: () => ctx.dispatch({ type: 'settings' }),
    });
  render();
  void ctx.week(true).then(() => ctx.isCurrent(id) && render());
}

export function enterWeek(ctx: AppCtx, id: number): void {
  // The menu banner is put up by the ad director; the +100 Loot button shows only when it offers
  // loot_bonus (never in a visit that began with the after_dry_run midgame).
  ctx.later(id, ctx.week(true), (wb) => {
    let bonus = offerLootBonus(ctx);
    const shot = withPending(wb.shot, loadPending(ctx.store));
    const view = {
      info: wb.week,
      global: wb.global,
      friends: wb.friends,
      shot,
      signedIn: ctx.session.isMember(),
    };
    const best = bestOf(practiceBest(ctx.store, wb.building.id), wb.friends);
    const model = weekModel(wb.building, view, ctx.now(), best);
    const render = (): void => {
      if (ctx.isCurrent(id)) renderWeek(ctx.dom.screen, model, actions, bonus);
    };
    const actions: WeekActions = {
      dryRun: () => ctx.dispatch({ type: 'dryRun' }),
      takeShot: () => ctx.dispatch({ type: 'takeShot', signedIn: ctx.session.isMember() }),
      resumeShot: () => void recoverShot(ctx, () => ctx.isCurrent(id) && enterWeek(ctx, id)),
      debrief: () =>
        wb.week.number !== null && ctx.dispatch({ type: 'shotDebrief', weekId: wb.week.number }),
      rookie: () => ctx.dispatch({ type: 'rookie' }),
      shop: () => ctx.dispatch({ type: 'shop' }),
      profile: () => ctx.dispatch({ type: 'settings' }),
      back: () => ctx.dispatch({ type: 'back' }),
      lootBonus: () =>
        bonus === 'offer' &&
        watchLootBonus(ctx, (b) => {
          bonus = b;
          render();
        }),
    };
    render();
  });
}

export function enterEntry(ctx: AppCtx, id: number): void {
  ctx.later(id, ctx.week(), (wb) => {
    let scout: ScoutCam = 'none';
    if (ctx.ads.scoutCamReady()) scout = 'ready';
    else if (ctx.ads.offer('scout_cam')) scout = 'offer';
    const render = (): void => {
      if (!ctx.isCurrent(id)) return;
      renderEntry(ctx.dom.screen, entryModel(wb.building, dryFloors(ctx, wb), scout), {
        pick: (entry) => ctx.dispatch({ type: 'pickEntry', entry }),
        scoutCam: () => {
          scout = 'watching';
          render();
          void ctx.ads.watch('scout_cam').then((done) => {
            scout = done ? 'ready' : 'failed';
            render();
          });
        },
        back: () => ctx.dispatch({ type: 'back' }),
      });
    };
    render();
  });
}

/** Profile waits for the session (it may still be starting) so it knows the friend code. */
export function enterProfile(ctx: AppCtx, id: number): void {
  ctx.later(id, ctx.session.ready(), (me) => showProfile(ctx, id, me));
}

function showProfile(ctx: AppCtx, id: number, first: MeResponse | null): void {
  let me = first;
  const name = { status: '', error: false, busy: false };
  const saveName = (raw: string): void => {
    if (name.busy || me === null) return;
    const problem = nameInputProblem(raw, me.displayName);
    if (problem !== null) {
      name.status = problem;
      name.error = true;
      return render();
    }
    name.busy = true;
    name.status = 'Saving…';
    name.error = false;
    render();
    ctx.api
      .setName(raw)
      .then(async (next) => {
        me = (await ctx.session.refresh()) ?? next;
        name.status = 'Saved. It shows on the boards from now on.';
      })
      .catch((err: unknown) => {
        const e = asApiError(err);
        name.status =
          e.code === 'name_taken'
            ? 'That name is taken.'
            : e.message !== ''
              ? e.message
              : 'Could not save your name.';
        name.error = true;
      })
      .finally(() => {
        name.busy = false;
        render();
      });
  };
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
    const friends = h(
      'div',
      'profile-top',
      renderNameEditor(nameEditorModel(me, ctx.now(), name.status, name.error), { save: saveName }),
      renderFriends(friendsModel(state), {
        add: (code) => add(code),
        signIn: () => ctx.dispatch({ type: 'signIn' }),
      }),
    );
    renderSettings(
      ctx.dom.screen,
      settingsModel(loadSettings(ctx.store)),
      {
        change: (next) => {
          if (next.stats !== loadSettings(ctx.store).stats) {
            ctx.telemetry.setConsent(next.stats === true);
          }
          saveSettings(ctx.store, next);
          ctx.audio.setVolume(next.volume);
        },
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
        if (r.added) ctx.telemetry.analytics.track('friend_add', { via: 'code' });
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
