// Friends on the Profile screen: your 6-character code to give out, add a crew by theirs, and the
// list. Friends are mutual at once and show on the week screen's friends board. Signed-in only:
// a guest's code would stop working when it signs in (the server folds the guest away).
import type { Friend } from '@one-job/shared';
import { button, h } from './dom';

export type FriendsState = {
  online: boolean;
  signedIn: boolean;
  code: string | null;
  friends: Friend[] | null; // null while loading
  status: string;
  error: boolean;
};

export type FriendsModel = {
  code: string | null;
  names: string[];
  empty: string;
  status: string;
  error: boolean;
  canAdd: boolean;
  signIn: boolean;
};

export function friendsModel(s: FriendsState): FriendsModel {
  if (!s.online) {
    return {
      code: null,
      names: [],
      empty: 'Offline: friends need a connection.',
      status: '',
      error: false,
      canAdd: false,
      signIn: false,
    };
  }
  if (!s.signedIn) {
    return {
      code: null,
      names: [],
      empty: 'Sign in to get your friend code and add your crew.',
      status: '',
      error: false,
      canAdd: false,
      signIn: true,
    };
  }
  return {
    code: s.code,
    names: (s.friends ?? []).map((f) => f.displayName),
    empty: s.friends === null ? 'Loading…' : 'No friends yet. Swap codes to race each other.',
    status: s.status,
    error: s.error,
    canAdd: true,
    signIn: false,
  };
}

/** Plain-language message for a failed POST /friends. */
export function addFriendError(code: string): string {
  switch (code) {
    case 'not_found':
      return 'No crew has that code.';
    case 'bad_request':
      return 'Codes are 6 letters and numbers, and not your own.';
    case 'too_many_friends':
      return 'That friend list is full.';
    case 'rate_limited':
      return 'Too many tries. Wait a few minutes.';
    case 'network':
      return 'Cannot reach the server.';
    default:
      return 'Could not add that friend.';
  }
}

export type FriendsActions = { add(code: string): void; signIn(): void };

export function renderFriends(m: FriendsModel, on: FriendsActions): HTMLElement {
  const parts: (HTMLElement | null)[] = [h('h3', '', 'Friends')];
  if (m.code !== null) {
    parts.push(h('p', 'friend-code', 'Your code: ', h('b', '', m.code)));
  }
  if (m.canAdd) {
    const input = h('input', 'text-input code-input');
    input.maxLength = 8;
    input.placeholder = 'ABC123';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', 'Friend code');
    const add = button('Add', () => on.add(input.value));
    add.type = 'submit';
    const form = h('form', 'friend-form', input, add);
    form.addEventListener('submit', (e) => e.preventDefault());
    parts.push(form);
  }
  if (m.status !== '') parts.push(h('p', m.error ? 'form-status error' : 'form-status', m.status));
  parts.push(
    m.names.length === 0
      ? h('p', 'board-empty', m.empty)
      : h('ul', 'friend-list', ...m.names.map((n) => h('li', 'row', h('span', '', n)))),
  );
  if (m.signIn) parts.push(button('Sign in', on.signIn));
  return h('div', 'friends', ...parts);
}
