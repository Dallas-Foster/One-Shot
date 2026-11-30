// What the HUD shows (docs/spec-client.md, HUD): heat bar, police clock once it starts, bags and
// carried value, gadget slots with charges, noise indicator, floor name — plus the hold-to-interact
// bar and the vault dial when the player is at the vault. Pure: every number comes from the RunView.
import {
  Gadget,
  HEAT_MAX,
  HEAT_POLICE_EARLY,
  INTERACT_REACH_UNITS,
  InteractKind,
  NOISE_RUN_RADIUS_UNITS,
  SUB,
  tileCentre,
  type Building,
  type RunView,
  type SimEvent,
} from '@one-job/sim';
import { GADGET_NAMES, formatClock, formatMoney } from './format';

export type HudUi = {
  gadget: number; // selected slot (Gadget code)
  sneak: boolean; // C toggle
  noise: number; // 0–1 from the NoiseMeter
  revealCode: boolean; // dev aid: show the next dial number
};

export type GadgetSlot = { key: string; name: string; charges: number; selected: boolean };

export type VaultPanel = {
  dial: string;
  stage: number; // numbers solved, 0–3
  state: 'dial' | 'locked' | 'drilling';
  drill: string | null;
  next: number | null; // only when revealCode
};

export type HudModel = {
  floor: string;
  heat: number;
  heatPct: number;
  heatLevel: 'low' | 'mid' | 'high';
  clean: boolean;
  police: { clock: string; urgent: boolean } | null;
  bags: number;
  value: string;
  keycards: { red: boolean; blue: boolean };
  gadgets: GadgetSlot[];
  noise: number;
  sneak: boolean;
  prompt: { label: string; progress: number } | null;
  vault: VaultPanel | null;
};

const ORDINALS = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor'];

/** Floor name, with the vault floor marked. */
export function floorName(b: Building, floor: number): string {
  const name = ORDINALS[floor] ?? `Floor ${floor}`;
  return floor === b.vault.floor ? `${name} · Vault` : name;
}

export function heatLevel(heat: number): HudModel['heatLevel'] {
  if (heat >= HEAT_POLICE_EARLY) return 'high';
  if (heat >= HEAT_POLICE_EARLY / 2) return 'mid';
  return 'low';
}

const INTERACT_LABELS: Readonly<Record<number, string>> = {
  [InteractKind.Door]: 'Opening door',
  [InteractKind.Keycard]: 'Taking keycard',
  [InteractKind.Loot]: 'Bagging loot',
  [InteractKind.Glass]: 'Cutting glass',
};

/** True if the player is within reach of the vault door (the same test the sim uses). */
export function nearVault(v: RunView, b: Building): boolean {
  const d = b.vault;
  if (v.player.floor !== d.floor) return false;
  const dx = v.player.x - tileCentre(d.doorX);
  const dy = v.player.y - tileCentre(d.doorY);
  return dx * dx + dy * dy <= INTERACT_REACH_UNITS * INTERACT_REACH_UNITS;
}

export function hudModel(v: RunView, b: Building, ui: HudUi): HudModel {
  const p = v.player;
  const it = p.interact;
  const label = INTERACT_LABELS[it.kind];
  const vault = v.vault;
  const showVault = !vault.open && (nearVault(v, b) || vault.drillTicks > 0);
  return {
    floor: floorName(b, p.floor),
    heat: v.heat,
    heatPct: Math.round((v.heat / HEAT_MAX) * 100),
    heatLevel: heatLevel(v.heat),
    clean: v.clean,
    police:
      v.policeClock === null
        ? null
        : { clock: formatClock(v.policeClock), urgent: v.policeClock <= 10 * 30 },
    bags: v.lootTaken.filter(Boolean).length, // every bag taken is carried (no drops)
    value: formatMoney(p.carriedValue),
    keycards: { red: p.keycards.red, blue: p.keycards.blue },
    gadgets: [Gadget.Decoy, Gadget.Emp, Gadget.Smoke, Gadget.Cutter].map((g) => ({
      key: String(g),
      name: GADGET_NAMES[g] ?? '',
      charges: p.charges[g] ?? 0,
      selected: ui.gadget === g,
    })),
    noise: Math.max(0, Math.min(1, ui.noise)),
    sneak: ui.sneak,
    prompt:
      label !== undefined && it.total > 0
        ? { label, progress: Math.min(1, it.progress / it.total) }
        : null,
    vault: showVault
      ? {
          dial: String(vault.dial).padStart(2, '0'),
          stage: vault.stage,
          state: vault.drillTicks > 0 ? 'drilling' : vault.lockoutTicks > 0 ? 'locked' : 'dial',
          drill: vault.drillTicks > 0 ? formatClock(vault.drillTicks) : null,
          next: ui.revealCode ? (b.vault.code[vault.stage] ?? null) : null,
        }
      : null,
  };
}

/** Seconds for the noise indicator to fall back to silence. */
export const NOISE_FADE_SECONDS = 0.8;

/**
 * Noise indicator: noises the player makes (footsteps, doors, glass, drill) push it up in
 * proportion to their radius (running = full); it decays back to zero.
 */
export class NoiseMeter {
  level = 0;

  onEvents(events: readonly SimEvent[], v: RunView): void {
    for (const e of events) {
      if (e.type !== 'noise' || e.floor !== v.player.floor) continue;
      const mine =
        Math.hypot(e.x - v.player.x, e.y - v.player.y) <= 1.5 * SUB ||
        e.radius > NOISE_RUN_RADIUS_UNITS * 2;
      if (mine) this.level = Math.max(this.level, Math.min(1, e.radius / NOISE_RUN_RADIUS_UNITS));
    }
  }

  tick(dtMs: number): void {
    this.level = Math.max(0, this.level - dtMs / 1000 / NOISE_FADE_SECONDS);
  }
}
