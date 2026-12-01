// The app shell's analytics hooks (app/app.ts): screen changes, the first load, sign-in, ads.
import type { AnalyticsEvent, UserKind } from '@one-job/shared';
import type { AdEvent } from '../platform/ads';
import type { Action, Screen } from '../app/state';
import type { Analytics } from './analytics';
import { transitionEvents, type TransitionInfo } from './screen-events';

/** Send one typed event (the union narrows name and props together). */
export function send(a: Analytics, e: AnalyticsEvent): void {
  (a.track as (name: string, props: object) => void)(e.name, e.props);
}

export function trackTransition(
  a: Analytics,
  from: Screen,
  to: Screen,
  action: Action,
  info: TransitionInfo,
): void {
  for (const e of transitionEvents(from, to, action, info)) send(a, e);
}

/** app_loaded: how long the page took to be playable, where the player came from, which week. */
export function trackLoaded(
  a: Analytics,
  loadMs: number,
  referrer: string,
  week: number | null,
): void {
  a.track('app_loaded', { load_ms: Math.round(loadMs), referrer, week });
}

/** signin_done when a guest becomes a member. */
export function trackSignedIn(a: Analytics, kind: UserKind): void {
  if (kind === 'email' || kind === 'crazygames') a.track('signin_done', { method: kind });
}

/** Ad director events → ad_request / ad_start / ad_finish / ad_error / reward_granted. */
export function adEvent(e: AdEvent): AnalyticsEvent {
  const base = { type: e.type, placement: e.placement };
  switch (e.phase) {
    case 'request':
      return { name: 'ad_request', props: base };
    case 'start':
      return { name: 'ad_start', props: base };
    case 'finish':
      return { name: 'ad_finish', props: base };
    case 'error':
      return { name: 'ad_error', props: { ...base, error: e.error ?? 'unknown' } };
    case 'reward':
      return { name: 'reward_granted', props: { placement: e.placement } };
  }
}
