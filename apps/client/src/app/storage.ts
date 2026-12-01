// What the client keeps on this device: whether the rookie job has been played, settings, the
// practice best per building (session.ts keeps the session token, pending.ts an unsent ranked
// finish). Values are parsed defensively: storage can be edited by hand or blocked entirely
// (private windows).
import { DEFAULT_KEYS, parseKeys, type KeyBindings } from '../game/keys';
import type { RunResult } from '../game/result';

export type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type Settings = {
  volume: number; // 0–100, master volume (audio/audio.ts; applies at once)
  bloom: boolean; // low-res bloom in the PS2 pass (render/bloom.ts; next run); on by default
  keys: KeyBindings; // controls (game/keys.ts; next run)
  /** Anonymous stats (analytics/): true or false once answered, null before the player is asked. */
  stats: boolean | null;
};

export const DEFAULT_SETTINGS: Settings = {
  volume: 80,
  bloom: true,
  keys: DEFAULT_KEYS,
  stats: null,
};

const KEY = {
  rookie: 'onejob.rookieDone',
  settings: 'onejob.settings',
  // v3: scores are points (dollars kept × the speed multiplier); older keys are ignored.
  best: (buildingId: string) => `onejob.best3.${buildingId}`,
} as const;

/** localStorage when it works, otherwise an in-memory map for this page load. */
export function browserStore(): KeyValueStore {
  try {
    const ls = window.localStorage;
    const probe = 'onejob.probe';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    return memoryStore();
  }
}

export function memoryStore(): KeyValueStore {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      m.set(k, v);
    },
    removeItem: (k) => {
      m.delete(k);
    },
  };
}

export function safeSet(store: KeyValueStore, key: string, value: string): void {
  try {
    store.setItem(key, value);
  } catch {
    // Quota or blocked storage: the game still runs, it just forgets.
  }
}

export function safeRemove(store: KeyValueStore, key: string): void {
  try {
    store.removeItem(key);
  } catch {
    // Blocked storage: nothing to remove.
  }
}

export function isFirstVisit(store: KeyValueStore): boolean {
  return store.getItem(KEY.rookie) !== '1';
}

export function markRookieDone(store: KeyValueStore): void {
  safeSet(store, KEY.rookie, '1');
}

export function clampVolume(v: number): number {
  return Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : DEFAULT_SETTINGS.volume;
}

/** Settings from their stored JSON; anything missing or malformed falls back to the default. */
export function parseSettings(raw: string | null): Settings {
  let data: unknown;
  try {
    data = raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    data = null;
  }
  const rec = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  return {
    volume: typeof rec.volume === 'number' ? clampVolume(rec.volume) : DEFAULT_SETTINGS.volume,
    bloom: typeof rec.bloom === 'boolean' ? rec.bloom : DEFAULT_SETTINGS.bloom,
    keys: parseKeys(rec.keys),
    stats: typeof rec.stats === 'boolean' ? rec.stats : null,
  };
}

export function loadSettings(store: KeyValueStore): Settings {
  return parseSettings(store.getItem(KEY.settings));
}

export function saveSettings(store: KeyValueStore, s: Settings): void {
  const data = { volume: clampVolume(s.volume), bloom: s.bloom, keys: s.keys, stats: s.stats };
  safeSet(store, KEY.settings, JSON.stringify(data));
}

/** Best practice score (whole dollars) for a building, or null if none yet. */
export function practiceBest(store: KeyValueStore, buildingId: string): number | null {
  const raw = store.getItem(KEY.best(buildingId));
  const n = raw === null ? NaN : Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

/** Store a finished practice run's score if it beats the best. Returns the previous best. */
export function recordPractice(store: KeyValueStore, r: RunResult): number | null {
  const before = practiceBest(store, r.buildingId);
  if (before === null || r.score > before) safeSet(store, KEY.best(r.buildingId), String(r.score));
  return before;
}
