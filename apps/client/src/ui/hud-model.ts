// What the HUD shows (docs/spec-client.md, HUD): heat bar, police clock once it starts, bags and
// carried value, gadget slots with charges, noise indicator, floor name — plus the hold-to-interact
// bar and the vault lock when the player is at the vault. Pure: every number comes from the RunView.
import {
  Gadget,
  HEAT_MAX,
  HEAT_POLICE_EARLY,
  INTERACT_REACH_UNITS,
  InteractKind,
  NOISE_RUN_RADIUS_UNITS,
  SUB,
  Tile,
  tileCentre,
  type Building,
  type RunView,
  type SimEvent,
} from '@one-job/sim';
import { DEFAULT_KEYS, codesFor, keyLabel, type KeyBindings } from '../game/keys';
import { GADGET_NAMES, formatClock, formatMoney } from './format';

export type HudUi = {
  gadget: number; // selected slot (Gadget code)
  sneak: boolean; // C toggle
  noise: number; // 0–1 from the NoiseMeter
  keys?: KeyBindings; // for the key names in prompts (default DEFAULT_KEYS)
};

export type GadgetSlot = { key: string; name: string; charges: number; selected: boolean };

export type VaultPanel = {
  stage: number; // rings solved, 0–3
  state: 'ring' | 'locked' | 'drilling';
  angle: number; // the current ring's turn on screen, degrees clockwise (interpolated)
  arc: number; // its green arc centre, degrees round the ring
  halfArc: number;
  drill: string | null;
  hint: string;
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
  /** Next to a closed keycard door without its keycard: "BLUE KEYCARD NEEDED". */
  notice: string | null;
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

/**
 * The colour of a closed keycard door the player is at (within interact reach) but cannot open,
 * or null. Doors already opened show in the view's tileChanges.
 */
export function lockedDoorAt(v: RunView, b: Building): 'red' | 'blue' | null {
  const p = v.player;
  const f = b.floors[p.floor];
  if (f === undefined) return null;
  const px = Math.trunc(p.x / SUB);
  const py = Math.trunc(p.y / SUB);
  for (let y = py - 1; y <= py + 1; y++) {
    for (let x = px - 1; x <= px + 1; x++) {
      if (x < 0 || y < 0 || x >= f.width || y >= f.height) continue;
      const t = f.tiles[y * f.width + x];
      const color = t === Tile.RedDoor ? 'red' : t === Tile.BlueDoor ? 'blue' : null;
      if (color === null || p.keycards[color]) continue;
      const opened = v.tileChanges.some((c) => c.floor === p.floor && c.x === x && c.y === y);
      if (opened) continue;
      const dx = p.x - tileCentre(x);
      const dy = p.y - tileCentre(y);
      if (dx * dx + dy * dy <= INTERACT_REACH_UNITS * INTERACT_REACH_UNITS) return color;
    }
  }
  return null;
}

/** True if the player is within reach of the vault door (the same test the sim uses). */
export function nearVault(v: RunView, b: Building): boolean {
  const d = b.vault;
  if (v.player.floor !== d.floor) return false;
  const dx = v.player.x - tileCentre(d.doorX);
  const dy = v.player.y - tileCentre(d.doorY);
  return dx * dx + dy * dy <= INTERACT_REACH_UNITS * INTERACT_REACH_UNITS;
}

/** Signed short way from angle a to angle b in degrees (−180…180). */
export function angleDelta(a: number, b: number): number {
  return ((((b - a + 180) % 360) + 360) % 360) - 180;
}

/**
 * The current ring's turn to draw: between the last two views like every actor, except that a
 * new ring (or the first frame) shows the latest view as is.
 */
export function ringAngle(prev: RunView | null, cur: RunView, alpha: number): number {
  const a = prev?.vault;
  const c = cur.vault;
  if (a === undefined || a.stage !== c.stage) return c.ring;
  const t = Math.min(1, Math.max(0, alpha));
  return (((a.ring + angleDelta(a.ring, c.ring) * t) % 360) + 360) % 360;
}

/** The lock prompt: "LEFT CLICK / E: STOP ON GREEN · SHIFT+E: DRILL". */
export function lockHint(keys: KeyBindings): string {
  const press = [...new Set([codesFor(keys, 'lock')[0], codesFor(keys, 'interact')[0]])]
    .filter((c): c is string => c !== undefined)
    .map(keyLabel);
  const run = codesFor(keys, 'run')[0];
  const use = codesFor(keys, 'interact')[0];
  const drill =
    run === undefined || use === undefined ? '' : ` · ${keyLabel(run)}+${keyLabel(use)}: DRILL`;
  return `${press.length === 0 ? '—' : press.join(' / ')}: STOP ON GREEN${drill}`.toUpperCase();
}

export function hudModel(
  v: RunView,
  b: Building,
  ui: HudUi,
  prev: RunView | null = null,
  alpha = 1,
): HudModel {
  const p = v.player;
  const it = p.interact;
  const label = INTERACT_LABELS[it.kind];
  const vault = v.vault;
  const showVault = !vault.open && (nearVault(v, b) || vault.drillTicks > 0);
  const locked = lockedDoorAt(v, b);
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
    notice: locked === null ? null : `${locked.toUpperCase()} KEYCARD NEEDED`,
    vault: showVault
      ? {
          stage: vault.stage,
          state: vault.drillTicks > 0 ? 'drilling' : vault.lockoutTicks > 0 ? 'locked' : 'ring',
          angle: ringAngle(prev, v, alpha),
          arc: vault.arc,
          halfArc: vault.halfArc,
          drill: vault.drillTicks > 0 ? formatClock(vault.drillTicks) : null,
          hint: lockHint(ui.keys ?? DEFAULT_KEYS),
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
