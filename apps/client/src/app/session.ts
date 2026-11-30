// The player's session: a guest token on the first visit (no sign-up until the ranked shot), the
// profile from GET /me, and sign-in (email magic link, or a token from the platform's sign-in such
// as CrazyGames), which merges the guest's practice data.
// The token lives in device storage, so other tabs share it: a link opened in a new tab signs
// this tab in too (app.ts forwards the storage event to adopt()).
import type { MeResponse } from '@one-job/shared';
import { asApiError, type Api } from './api';
import { safeRemove, safeSet, type KeyValueStore } from './storage';

export const SESSION_KEY = 'onejob.session';

export type SessionApi = Pick<Api, 'guest' | 'me' | 'magicStart' | 'magicVerify'>;

export type Session = ReturnType<typeof createSession>;

export function createSession(api: SessionApi, store: KeyValueStore) {
  let token: string | null = store.getItem(SESSION_KEY);
  let me: MeResponse | null = null;
  let starting: Promise<MeResponse | null> | null = null;
  const listeners = new Set<(me: MeResponse | null) => void>();

  const emit = (): void => listeners.forEach((cb) => cb(me));
  const save = (t: string, user: MeResponse): void => {
    token = t;
    me = user;
    safeSet(store, SESSION_KEY, t);
    emit();
  };

  /** Load the profile for the stored token, or make a guest. Null when the server is out of reach. */
  async function start(): Promise<MeResponse | null> {
    if (token !== null) {
      try {
        me = await api.me(token);
        emit();
        return me;
      } catch (err) {
        if (asApiError(err).status !== 401) return null; // offline: keep the token for later
        token = null;
        safeRemove(store, SESSION_KEY);
      }
    }
    try {
      const s = await api.guest();
      save(s.token, s.user);
      return s.user;
    } catch {
      return null;
    }
  }

  return {
    token: (): string | null => token,
    me: (): MeResponse | null => me,
    isMember: (): boolean => me !== null && me.kind !== 'guest',

    /** The profile once a session exists; retries after an offline start. */
    ready(): Promise<MeResponse | null> {
      if (me !== null) return Promise.resolve(me);
      starting ??= start().finally(() => {
        starting = null;
      });
      return starting;
    },

    /** Re-read the profile (e.g. after adding friends or a purchase). */
    async refresh(): Promise<MeResponse | null> {
      if (token === null) return this.ready();
      try {
        me = await api.me(token);
        emit();
      } catch {
        // Keep what we had.
      }
      return me;
    },

    /** A fresher profile from another call (a purchase, equipping, a Loot change). */
    set(next: MeResponse): void {
      if (me !== null && next.id !== me.id) return; // the session changed meanwhile
      me = next;
      emit();
    },

    /** Email a sign-in link. */
    async startMagic(email: string): Promise<void> {
      await this.ready();
      await api.magicStart(email);
    },

    /** Exchange a link token (from ?magic=) for a session, merging the current guest. */
    async verifyMagic(linkToken: string): Promise<MeResponse> {
      await this.ready();
      const s = await api.magicVerify(linkToken);
      save(s.token, s.user);
      return s.user;
    },

    /** Use a session token issued elsewhere (the platform's sign-in, e.g. /auth/crazygames). */
    async useToken(next: string): Promise<MeResponse> {
      const user = await api.me(next);
      save(next, user);
      return user;
    },

    /** Another tab changed the stored token (signed in, or a new guest). */
    async adopt(next: string | null): Promise<MeResponse | null> {
      if (next === token) return me;
      token = next;
      me = null;
      if (next === null) {
        emit();
        return null;
      }
      return this.ready();
    },

    onChange(cb: (me: MeResponse | null) => void): () => void {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}
