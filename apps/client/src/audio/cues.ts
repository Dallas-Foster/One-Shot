// SimEvents → sound cues (docs/spec-client.md, Audio). Pure: given a tick's events and the view,
// says which one-shot sounds to play, how loud, and where in the stereo field. Sounds placed in
// the world are panned by their screen side (the iso camera puts +x −y on the right) and fade
// with distance from the player; other floors are muffled. Loops (drill, alarm, siren) and the
// music phase follow the view, not events: see loopsFor and musicPhase.
import {
  Gadget,
  Gait,
  GuardMode,
  RunStatus,
  SUB,
  Tile,
  type Building,
  type RunView,
  type SimEvent,
} from '@one-job/sim';

/** Every generated sound effect (public/assets/audio/sfx/<name>.wav). */
export const SFX_NAMES = [
  'alarm-loop',
  'alarm-stinger',
  'bag-thump',
  'camera-alarm',
  'caught',
  'cutter-zip',
  'decoy-radio',
  'decoy-throw',
  'dial-click',
  'dial-correct',
  'dial-lockout',
  'door-keycard',
  'door-open',
  'drill-loop',
  'drill-start',
  'emp-pulse',
  'escape',
  'footstep-run-1',
  'footstep-run-2',
  'footstep-sneak',
  'footstep-walk-1',
  'footstep-walk-2',
  'gadget-select',
  'glass-cut',
  'glass-pop',
  'guard-alert',
  'guard-lost',
  'guard-suspicious',
  'heat-up',
  'keycard-pickup',
  'loot-bonds',
  'loot-cash',
  'loot-gold',
  'police-clock',
  'siren-loop',
  'siren-pass',
  'smoke-hiss',
  'ui-back',
  'ui-click',
  'ui-confirm',
  'vault-open',
] as const;
export type SfxName = (typeof SFX_NAMES)[number];
export type LoopName = Extract<SfxName, 'drill-loop' | 'alarm-loop' | 'siren-loop'>;

export type Cue = { name: SfxName; gain: number; pan: number };

/** Full volume within NEAR tiles, down to FAR_GAIN at FAR tiles and beyond. */
export const NEAR_TILES = 2;
export const FAR_TILES = 16;
export const FAR_GAIN = 0.15;
export const OTHER_FLOOR_GAIN = 0.4;
/** Tiles of screen offset that pan a sound fully to one side (pan is capped at ±PAN_MAX). */
export const PAN_TILES = 10;
export const PAN_MAX = 0.8;
/** Heat-up blips at most this often (ticks). */
export const HEAT_GAP_TICKS = 30;

type Where = { floor: number; x: number; y: number }; // tiles (fractional for actors)

/** Gain and pan for a sound at `at`, heard by the player in view. */
export function place(view: RunView, at: Where): { gain: number; pan: number } {
  const dx = at.x - view.player.x / SUB;
  const dy = at.y - view.player.y / SUB;
  const d = Math.hypot(dx, dy);
  const t = Math.min(1, Math.max(0, (d - NEAR_TILES) / (FAR_TILES - NEAR_TILES)));
  const floorGain = at.floor === view.player.floor ? 1 : OTHER_FLOOR_GAIN;
  const pan = Math.min(PAN_MAX, Math.max(-PAN_MAX, (dx - dy) / PAN_TILES));
  return { gain: (1 - t * (1 - FAR_GAIN)) * floorGain, pan };
}

const LOOT_SFX = { cash: 'loot-cash', bonds: 'loot-bonds', gold: 'loot-gold' } as const;
const GADGET_SFX: Partial<Record<number, SfxName>> = {
  [Gadget.Decoy]: 'decoy-throw',
  [Gadget.Emp]: 'emp-pulse',
  [Gadget.Smoke]: 'smoke-hiss',
  [Gadget.Cutter]: 'cutter-zip',
};

export type CueMapper = { cues(events: readonly SimEvent[], view: RunView): Cue[] };

/** A mapper for one run (it remembers guard modes, step parity and the last heat blip). */
export function createCueMapper(b: Building): CueMapper {
  const modes = new Map<number, number>();
  let walkStep = 0;
  let runStep = 0;
  let heatAt = Number.NEGATIVE_INFINITY;

  const tileAt = (w: Where): number => {
    const f = b.floors[w.floor];
    return f === undefined ? Tile.Floor : (f.tiles[w.y * f.width + w.x] ?? Tile.Floor);
  };

  const cueFor = (e: SimEvent, view: RunView, out: Cue[]): void => {
    const at = (name: SfxName, w: Where, gain = 1): void => {
      const p = place(view, w);
      out.push({ name, gain: gain * p.gain, pan: p.pan });
    };
    const near = (name: SfxName, gain = 1): void => {
      out.push({ name, gain, pan: 0 });
    };
    switch (e.type) {
      case 'footstep':
        if (e.gait === Gait.Sneak) return near('footstep-sneak', 0.25);
        if (e.gait === Gait.Run)
          return near(runStep++ % 2 === 0 ? 'footstep-run-1' : 'footstep-run-2', 0.5);
        if (e.gait === Gait.Walk)
          return near(walkStep++ % 2 === 0 ? 'footstep-walk-1' : 'footstep-walk-2', 0.35);
        return;
      case 'door-open': {
        const code = tileAt(e);
        const keyed = code === Tile.RedDoor || code === Tile.BlueDoor;
        return at(keyed ? 'door-keycard' : 'door-open', e);
      }
      case 'glass-cut':
        return at('glass-cut', e);
      case 'keycard':
        return near('keycard-pickup');
      case 'loot':
        near(LOOT_SFX[e.lootType]);
        return near('bag-thump', 0.6);
      case 'gadget': {
        const name = GADGET_SFX[e.gadget];
        if (name !== undefined) at(name, e);
        return;
      }
      case 'guard-mode': {
        const before = modes.get(e.guard) ?? GuardMode.Patrol;
        modes.set(e.guard, e.mode);
        const g = view.guards[e.guard];
        const w = g === undefined ? null : { floor: g.floor, x: g.x / SUB, y: g.y / SUB };
        const name: SfxName | null =
          e.mode === GuardMode.Alert
            ? 'guard-alert'
            : e.mode === GuardMode.Suspicious && before === GuardMode.Patrol
              ? 'guard-suspicious'
              : e.mode === GuardMode.Patrol && before !== GuardMode.Patrol
                ? 'guard-lost'
                : null;
        if (name === null) return;
        // The alert sting is a warning to the player: never quieter than half volume.
        if (w === null) return near(name);
        if (name === 'guard-alert') {
          const p = place(view, w);
          return void out.push({ name, gain: Math.max(0.5, p.gain), pan: p.pan });
        }
        return at(name, w);
      }
      case 'camera-alarm': {
        const c = b.cameras[e.camera];
        return c === undefined ? near('camera-alarm') : at('camera-alarm', c);
      }
      case 'heat':
        if (e.delta <= 0 || view.tick - heatAt < HEAT_GAP_TICKS) return;
        heatAt = view.tick;
        return near('heat-up', 0.5);
      case 'dial-click':
        return near(e.correct ? 'dial-correct' : 'dial-click');
      case 'dial-lockout':
        return near('dial-lockout');
      case 'drill-start':
        return near('drill-start');
      case 'vault-open':
        near('vault-open');
        return near('alarm-stinger', 0.9);
      case 'police-clock':
        return near('police-clock');
      case 'police-spawn':
        return near('siren-pass', 0.7);
      case 'escaped':
        return near('escape');
      case 'caught':
        return near('caught');
      case 'noise':
      case 'interact-cancel':
      case 'vault-reached':
        return;
    }
  };

  return {
    cues(events, view) {
      const out: Cue[] = [];
      for (const e of events) cueFor(e, view, out);
      return out;
    },
  };
}

/** Loops that should be sounding for a view, with their gain. */
export function loopsFor(view: RunView): Map<LoopName, number> {
  const out = new Map<LoopName, number>();
  if (view.status !== RunStatus.Running) return out;
  if (view.vault.drillTicks > 0 && !view.vault.open) out.set('drill-loop', 0.45);
  if (view.vault.open) out.set('alarm-loop', 0.18);
  if (view.policeClock !== null) out.set('siren-loop', 0.22);
  return out;
}

/** Music during a run: the getaway track once the vault is open or the police are coming. */
export function musicPhase(view: RunView): 'infiltrate' | 'getaway' {
  return view.vault.open || view.policeClock !== null ? 'getaway' : 'infiltrate';
}
