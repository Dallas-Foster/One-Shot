// Analytics and error reports wired to the browser: env keys (VITE_POSTHOG_KEY, VITE_POSTHOG_HOST,
// VITE_SENTRY_DSN), the stats setting (asked once by a small prompt, changeable in Settings), a
// random distinct id kept only with consent, a flush every 10 s and when the page is hidden, and
// in dev builds an overlay listing events as they fire.
import type { EventName } from '@one-job/shared';
import {
  loadSettings,
  safeRemove,
  safeSet,
  saveSettings,
  type KeyValueStore,
} from '../app/storage';
import { createAnalytics, type Analytics } from './analytics';
import { createErrorReporter, installErrorHandlers, type ErrorReporter } from './errors';

const ANON_KEY = 'onejob.anon';
const FLUSH_MS = 10_000;
const dryKey = (buildingId: string): string => `onejob.dryRuns.${buildingId}`;

export type Telemetry = {
  analytics: Analytics;
  errors: ErrorReporter;
  /** Dry runs finished on this device for a building (shot_start's dry_runs_before). */
  dryRuns(buildingId: string): number;
  /** The stats setting changed (Settings or the prompt). Opting out forgets the id. */
  setConsent(on: boolean): void;
};

/** Text/plain POST that survives the page closing (no CORS preflight for text/plain). */
function post(url: string, body: string): void {
  try {
    void fetch(url, {
      method: 'POST',
      body,
      keepalive: body.length < 60_000,
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    }).catch(() => undefined);
  } catch {
    // Offline or blocked: analytics never get in the way of the game.
  }
}

function hex32(): string {
  return crypto.randomUUID().replace(/-/g, '');
}

export function startTelemetry(store: KeyValueStore, build: string): Telemetry {
  const env = import.meta.env;
  const release = __RELEASE__;
  const key = env.VITE_POSTHOG_KEY || undefined;
  const overlay = env.DEV ? devOverlay() : null;
  const anonId = (): string => {
    const known = store.getItem(ANON_KEY);
    if (known !== null) return known;
    const id = crypto.randomUUID();
    safeSet(store, ANON_KEY, id);
    return id;
  };
  const analytics = createAnalytics({
    key,
    host: env.VITE_POSTHOG_HOST || undefined,
    build,
    release,
    consented: () => loadSettings(store).stats === true,
    distinctId: anonId,
    now: Date.now,
    send: post,
    onTrack: (name, props) => {
      overlay?.(name, props);
      if (name === 'dry_end' && props['reason'] !== 'quit') {
        const k = dryKey(String(props['building']));
        safeSet(store, k, String(Number(store.getItem(k) ?? '0') + 1));
      }
    },
  });
  const errors = createErrorReporter({
    dsn: env.VITE_SENTRY_DSN || undefined,
    build,
    release,
    environment: env.DEV ? 'development' : 'production',
    url: () => location.href,
    now: Date.now,
    eventId: hex32,
    send: post,
  });
  installErrorHandlers(window, errors);
  window.setInterval(() => analytics.flush(), FLUSH_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) analytics.flush();
  });
  window.addEventListener('pagehide', () => analytics.flush());

  const t: Telemetry = {
    analytics,
    errors,
    dryRuns: (id) => Number(store.getItem(dryKey(id)) ?? '0') || 0,
    setConsent(on) {
      saveSettings(store, { ...loadSettings(store), stats: on });
      if (!on) safeRemove(store, ANON_KEY);
    },
  };
  // Ask once, only when there is somewhere to send stats.
  if (key !== undefined && loadSettings(store).stats === null) consentPrompt(t);
  return t;
}

/** The one-time "share anonymous stats?" bar along the bottom of the page. */
function consentPrompt(t: Telemetry): void {
  const bar = document.createElement('div');
  bar.className = 'consent';
  bar.setAttribute('role', 'dialog');
  bar.setAttribute('aria-label', 'Anonymous stats');
  const text = document.createElement('p');
  text.textContent =
    'Share anonymous gameplay stats to help improve ONE JOB? No email or account details. You can change this in Profile.';
  const answer = (on: boolean): void => {
    t.setConsent(on);
    bar.remove();
  };
  const yes = document.createElement('button');
  yes.type = 'button';
  yes.className = 'btn btn-primary';
  yes.textContent = 'Yes, share';
  yes.addEventListener('click', () => answer(true));
  const no = document.createElement('button');
  no.type = 'button';
  no.className = 'btn';
  no.textContent = 'No thanks';
  no.addEventListener('click', () => answer(false));
  const more = document.createElement('a');
  more.href = '/privacy';
  more.target = '_blank';
  more.rel = 'noopener';
  more.textContent = 'Privacy';
  bar.append(text, yes, no, more);
  document.body.append(bar);
}

/** Dev builds: the last few events, bottom left, as they fire. */
function devOverlay(): (name: EventName, props: Record<string, unknown>) => void {
  const box = document.createElement('ol');
  box.className = 'dev-events';
  document.body.append(box);
  return (name, props) => {
    const li = document.createElement('li');
    li.textContent = `${name} ${JSON.stringify(props)}`;
    box.prepend(li);
    while (box.children.length > 8) box.lastElementChild?.remove();
  };
}
