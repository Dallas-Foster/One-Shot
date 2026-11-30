// SimEvent → sound cues (audio/cues.ts), loops, music phase and the screen music groups.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  Gadget,
  Gait,
  GuardMode,
  RunStatus,
  SUB,
  Tile,
  createRun,
  getView,
  type RunView,
  type SimEvent,
} from '@one-job/sim';
import {
  FAR_GAIN,
  FAR_TILES,
  OTHER_FLOOR_GAIN,
  PAN_MAX,
  SFX_NAMES,
  createCueMapper,
  loopsFor,
  musicPhase,
  place,
} from '../src/audio/cues';
import { musicForScreen } from '../src/audio/music';
import { building1 } from './helpers';

const b = building1();
const fresh = (): RunView =>
  getView(createRun(b, { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));
const names = (events: SimEvent[], view = fresh(), m = createCueMapper(b)): string[] =>
  m.cues(events, view).map((c) => c.name);

describe('SFX_NAMES', () => {
  it('matches the generated files exactly', () => {
    const dir = fileURLToPath(new URL('../public/assets/audio/sfx', import.meta.url));
    const files = readdirSync(dir)
      .filter((f) => f.endsWith('.wav'))
      .map((f) => f.slice(0, -4))
      .sort();
    expect([...SFX_NAMES].sort()).toEqual(files);
  });

  it('has a track for every music group', () => {
    const dir = fileURLToPath(new URL('../public/assets/audio/music', import.meta.url));
    expect(readdirSync(dir).sort()).toEqual(['getaway.wav', 'infiltrate.wav', 'menu.wav']);
  });
});

describe('place', () => {
  it('is full volume and centred on the player', () => {
    const v = fresh();
    const p = place(v, { floor: v.player.floor, x: v.player.x / SUB, y: v.player.y / SUB });
    expect(p).toEqual({ gain: 1, pan: 0 });
  });

  it('fades with distance, muffles other floors, and pans by screen side', () => {
    const v = fresh();
    const px = v.player.x / SUB;
    const py = v.player.y / SUB;
    const far = place(v, { floor: v.player.floor, x: px + FAR_TILES + 5, y: py });
    expect(far.gain).toBeCloseTo(FAR_GAIN);
    expect(far.pan).toBe(PAN_MAX); // +x is screen right
    expect(place(v, { floor: v.player.floor, x: px, y: py + 4 }).pan).toBeLessThan(0);
    const below = place(v, { floor: v.player.floor + 1, x: px, y: py });
    expect(below.gain).toBeCloseTo(OTHER_FLOOR_GAIN);
  });
});

describe('createCueMapper', () => {
  it('alternates walk and run steps; sneaking is one soft step', () => {
    const m = createCueMapper(b);
    const step = (gait: number): SimEvent => ({
      type: 'footstep',
      floor: 0,
      x: 0,
      y: 0,
      gait: gait as typeof Gait.Walk,
    });
    expect(names([step(Gait.Walk), step(Gait.Walk), step(Gait.Run)], fresh(), m)).toEqual([
      'footstep-walk-1',
      'footstep-walk-2',
      'footstep-run-1',
    ]);
    const sneak = m.cues([step(Gait.Sneak)], fresh())[0];
    expect(sneak?.name).toBe('footstep-sneak');
    expect(sneak?.gain).toBeLessThan(0.35);
    expect(names([step(Gait.Still)])).toEqual([]);
  });

  it('plays the keycard door sound on red and blue doors', () => {
    const f = b.floors[0];
    if (f === undefined) throw new Error('no floor');
    const find = (code: number): { x: number; y: number } | null => {
      const i = f.tiles.indexOf(code);
      return i < 0 ? null : { x: i % f.width, y: Math.trunc(i / f.width) };
    };
    const plain = find(Tile.Door);
    if (plain === null) throw new Error('building 1 has no door on floor 0');
    expect(names([{ type: 'door-open', floor: 0, ...plain }])).toEqual(['door-open']);
    for (let fl = 0; fl < b.floors.length; fl++) {
      const tiles = b.floors[fl]?.tiles ?? [];
      const w = b.floors[fl]?.width ?? 1;
      const i = tiles.findIndex((t) => t === Tile.RedDoor || t === Tile.BlueDoor);
      if (i < 0) continue;
      const e: SimEvent = { type: 'door-open', floor: fl, x: i % w, y: Math.trunc(i / w) };
      expect(names([e])).toEqual(['door-keycard']);
    }
  });

  it('maps pickups, gadgets, the vault and the ending', () => {
    expect(names([{ type: 'loot', index: 0, lootType: 'gold', value: 1 }])).toEqual([
      'loot-gold',
      'bag-thump',
    ]);
    expect(names([{ type: 'keycard', index: 0, color: 'red' }])).toEqual(['keycard-pickup']);
    expect(names([{ type: 'gadget', gadget: Gadget.Emp, floor: 0, x: 3, y: 3 }])).toEqual([
      'emp-pulse',
    ]);
    expect(names([{ type: 'glass-cut', floor: 0, x: 3, y: 3 }])).toEqual(['glass-cut']);
    expect(
      names([
        { type: 'dial-click', dial: 3, stage: 1, correct: true },
        { type: 'dial-click', dial: 4, stage: 1, correct: false },
        { type: 'dial-lockout' },
        { type: 'drill-start' },
        { type: 'vault-open' },
        { type: 'police-clock', ticks: 100 },
        { type: 'police-spawn', count: 2 },
        { type: 'escaped', exit: 0 },
        { type: 'caught', by: 'guard' },
      ]),
    ).toEqual([
      'dial-correct',
      'dial-click',
      'dial-lockout',
      'drill-start',
      'vault-open',
      'alarm-stinger',
      'police-clock',
      'siren-pass',
      'escape',
      'caught',
    ]);
    expect(names([{ type: 'noise', floor: 0, x: 0, y: 0, radius: 3 }])).toEqual([]);
    expect(names([{ type: 'camera-alarm', camera: 0 }])).toEqual(['camera-alarm']);
  });

  it('stings on alert, chirps on first suspicion, sighs when a guard gives up', () => {
    const m = createCueMapper(b);
    const v = fresh();
    const mode = (md: number): SimEvent => ({
      type: 'guard-mode',
      guard: 0,
      mode: md as typeof GuardMode.Patrol,
    });
    expect(names([mode(GuardMode.Suspicious)], v, m)).toEqual(['guard-suspicious']);
    expect(names([mode(GuardMode.Investigate)], v, m)).toEqual([]);
    expect(names([mode(GuardMode.Alert)], v, m)).toEqual(['guard-alert']);
    expect(names([mode(GuardMode.Search)], v, m)).toEqual([]);
    expect(names([mode(GuardMode.Patrol)], v, m)).toEqual(['guard-lost']);
    const alert = m.cues([mode(GuardMode.Alert)], v)[0];
    expect(alert?.gain).toBeGreaterThanOrEqual(0.5); // the warning is never faint
  });

  it('blips on heat rises at most once per gap', () => {
    const m = createCueMapper(b);
    const v = fresh();
    const heat: SimEvent = { type: 'heat', heat: 10, delta: 5 };
    expect(names([heat, heat], v, m)).toEqual(['heat-up']);
    expect(names([{ type: 'heat', heat: 5, delta: -5 }], { ...v, tick: v.tick + 100 }, m)).toEqual(
      [],
    );
    expect(names([heat], { ...v, tick: v.tick + 100 }, m)).toEqual(['heat-up']);
  });
});

describe('loops and music phase', () => {
  it('drills while drilling, alarms once open, sirens with the police clock', () => {
    const v = fresh();
    expect([...loopsFor(v).keys()]).toEqual([]);
    expect(musicPhase(v)).toBe('infiltrate');
    const drilling = { ...v, vault: { ...v.vault, drillTicks: 10 } };
    expect([...loopsFor(drilling).keys()]).toEqual(['drill-loop']);
    const open = { ...v, vault: { ...v.vault, open: true }, policeClock: 300 };
    expect([...loopsFor(open).keys()].sort()).toEqual(['alarm-loop', 'siren-loop']);
    expect(musicPhase(open)).toBe('getaway');
    expect(loopsFor({ ...open, status: RunStatus.Escaped }).size).toBe(0);
  });

  it('groups screens: menus share a track, runs and the walk-in infiltrate', () => {
    expect(musicForScreen('boot')).toBeNull();
    for (const s of ['title', 'week', 'shop', 'results', 'rankedResults'] as const)
      expect(musicForScreen(s)).toBe('menu');
    for (const s of ['walkIn', 'run', 'ranked', 'resume'] as const)
      expect(musicForScreen(s)).toBe('infiltrate');
  });
});
