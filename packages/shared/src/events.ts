// Analytics events (docs/spec-analytics.md): every event and its properties. The client's
// analytics module only accepts these, so nothing undefined can be sent. Every event also gets
// `build` (site | crazygames) and `release` (the commit) added when it is sent.

export type EventProps = {
  app_loaded: { load_ms: number; referrer: string; week: number | null };
  rookie_start: Record<string, never>;
  rookie_end: { duration_ticks: number; completed: boolean };
  dry_start: { building: string; entry: number };
  dry_end: {
    building: string;
    entry: number;
    score: number;
    ticks: number;
    caught: boolean;
    clean: boolean;
    reason: 'escaped' | 'caught' | 'quit';
  };
  signin_prompt: { trigger: 'shot' | 'purchase' | 'profile' };
  signin_done: { method: 'email' | 'crazygames' };
  shot_start: { dry_runs_before: number };
  shot_resume: Record<string, never>;
  shot_end: { score: number; ticks: number; clean: boolean; caught: boolean };
  results_view: { mode: 'rookie' | 'dry' | 'ranked'; rank: number | null };
  debrief_view: { phase_lost: string | null };
  share_click: { source: 'results' | 'debrief'; score: number };
  friend_add: { via: 'code' };
  ad_request: { type: 'midgame' | 'rewarded'; placement: string };
  ad_start: { type: 'midgame' | 'rewarded'; placement: string };
  ad_finish: { type: 'midgame' | 'rewarded'; placement: string };
  ad_error: { type: 'midgame' | 'rewarded'; placement: string; error: string };
  reward_granted: { placement: string };
  shop_open: { source: 'title' | 'week' | 'checkout' };
  item_view: { item_id: string };
  checkout_start: { item_id: string; amount_cents: number };
  purchase_complete: { item_id: string; amount_cents: number; provider: string };
  loot_spend: { item_id: string; cost: number };
  equip: { item_id: string };
  // Server-side (no player id): validation of ranked runs.
  shot_validated: { score: number; ticks: number };
  shot_rejected: { reason: string };
};

export type EventName = keyof EventProps;

export const EVENT_NAMES: readonly EventName[] = [
  'app_loaded',
  'rookie_start',
  'rookie_end',
  'dry_start',
  'dry_end',
  'signin_prompt',
  'signin_done',
  'shot_start',
  'shot_resume',
  'shot_end',
  'results_view',
  'debrief_view',
  'share_click',
  'friend_add',
  'ad_request',
  'ad_start',
  'ad_finish',
  'ad_error',
  'reward_granted',
  'shop_open',
  'item_view',
  'checkout_start',
  'purchase_complete',
  'loot_spend',
  'equip',
  'shot_validated',
  'shot_rejected',
];

/** One event, name and matching properties. */
export type AnalyticsEvent = { [K in EventName]: { name: K; props: EventProps[K] } }[EventName];
