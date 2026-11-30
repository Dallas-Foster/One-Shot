// The Web Audio engine (audio/audio.ts) and per-run sound (audio/run-sound.ts) on a fake context.
import { describe, expect, it } from 'vitest';
import { createRun, getView, type RunView } from '@one-job/sim';
import {
  MUSIC_GAIN,
  createAudio,
  volumeGain,
  type AudioEngine,
  type ContextLike,
  type NodeLike,
} from '../src/audio/audio';
import { createRunSound } from '../src/audio/run-sound';
import { building1 } from './helpers';

class Param {
  value = 0;
  setTargetAtTime(v: number): void {
    this.value = v;
  }
  cancelScheduledValues(): void {}
}
class Node {
  out: NodeLike[] = [];
  connect(n: NodeLike): void {
    this.out.push(n);
  }
  disconnect(): void {}
}
class Gain extends Node {
  gain = new Param();
}
class Panner extends Node {
  pan = new Param();
}
class Source extends Node {
  buffer: unknown = null;
  loop = false;
  started = false;
  stopAt: number | null = null;
  start(): void {
    this.started = true;
  }
  stop(when = 0): void {
    this.stopAt = when;
  }
}

function fake() {
  const sources: Source[] = [];
  const gains: Gain[] = [];
  const fetched: string[] = [];
  const gates = new Map<string, () => void>(); // urls held back until released
  const held = new Set<string>();
  let made = 0;
  const ctx: ContextLike & { state: string } = {
    currentTime: 0,
    destination: new Node(),
    state: 'suspended',
    resume() {
      ctx.state = 'running';
      return Promise.resolve();
    },
    createGain() {
      const g = new Gain();
      gains.push(g);
      return g;
    },
    createStereoPanner: () => new Panner(),
    createBufferSource() {
      const s = new Source();
      sources.push(s);
      return s;
    },
    decodeAudioData: (bytes) => Promise.resolve({ bytes }),
  };
  const engine = createAudio({
    makeContext: () => {
      made++;
      return ctx;
    },
    fetchBytes(url) {
      fetched.push(url);
      if (!held.has(url)) return Promise.resolve(new ArrayBuffer(1));
      return new Promise((resolve) => gates.set(url, () => resolve(new ArrayBuffer(1))));
    },
    baseUrl: '/a/',
  });
  return {
    engine,
    ctx,
    sources,
    master: () => gains[0] as Gain, // the first gain unlock() makes
    fetched,
    made: () => made,
    hold: (url: string) => held.add(url),
    release: (url: string) => gates.get(url)?.(),
  };
}
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const live = (s: Source[]): Source[] => s.filter((x) => x.started && x.stopAt === null);

describe('volume and mutes', () => {
  it('squares the volume slider', () => {
    expect(volumeGain(100)).toBe(1);
    expect(volumeGain(50)).toBe(0.25);
    expect(volumeGain(0)).toBe(0);
    expect(volumeGain(150)).toBe(1);
  });

  it('builds the graph on unlock and resumes a suspended context', () => {
    const f = fake();
    f.engine.unlock();
    f.engine.unlock();
    expect(f.made()).toBe(1);
    expect(f.ctx.state).toBe('running');
    expect(f.master().gain.value).toBeCloseTo(volumeGain(80));
  });

  it('stacks mutes by reason: ads and hidden tabs', () => {
    const f = fake();
    f.engine.unlock();
    f.engine.setVolume(100);
    f.engine.setMuted('ad', true);
    f.engine.setMuted('hidden', true);
    expect(f.master().gain.value).toBe(0);
    f.engine.setMuted('ad', false);
    expect(f.engine.muted).toBe(true);
    expect(f.master().gain.value).toBe(0);
    f.engine.setMuted('hidden', false);
    expect(f.master().gain.value).toBe(1);
  });

  it('drops one-shots while muted', async () => {
    const f = fake();
    f.engine.unlock();
    f.engine.preload(['door-open']);
    await flush();
    f.engine.setMuted('ad', true);
    f.engine.play({ name: 'door-open', gain: 1, pan: 0 });
    expect(f.sources).toHaveLength(0);
  });
});

describe('music', () => {
  it('waits for the unlock, then loops the wanted group on the music bus', async () => {
    const f = fake();
    f.engine.music('menu');
    expect(f.fetched).toEqual([]);
    f.engine.unlock();
    await flush();
    expect(f.fetched).toEqual(['/a/music/menu.wav']);
    const s = live(f.sources);
    expect(s).toHaveLength(1);
    expect(s[0]?.loop).toBe(true);
    const bus = (s[0]?.out[0] as Gain).out[0] as Gain;
    expect(bus.gain.value).toBe(MUSIC_GAIN);
  });

  it('crossfades between groups and keeps the same group playing', async () => {
    const f = fake();
    f.engine.unlock();
    f.engine.music('menu');
    await flush();
    f.engine.music('menu');
    await flush();
    expect(f.sources).toHaveLength(1);
    f.engine.music('infiltrate');
    await flush();
    expect(f.sources[0]?.stopAt).not.toBeNull();
    expect(live(f.sources)).toHaveLength(1);
    f.engine.music(null);
    expect(live(f.sources)).toHaveLength(0);
  });

  it('never starts a track that was switched away from while loading', async () => {
    const f = fake();
    f.engine.unlock();
    f.hold('/a/music/menu.wav');
    f.engine.music('menu');
    f.engine.music('getaway');
    await flush();
    f.release('/a/music/menu.wav');
    await flush();
    expect(f.sources).toHaveLength(1);
  });
});

describe('effects', () => {
  it('drops a one-shot whose buffer is not ready, and plays it once loaded', async () => {
    const f = fake();
    f.engine.unlock();
    f.engine.play({ name: 'dial-click', gain: 1, pan: 0 });
    expect(f.sources).toHaveLength(0);
    await flush();
    f.engine.play({ name: 'dial-click', gain: 0.5, pan: 0.4 });
    expect(f.sources).toHaveLength(1);
    const g = f.sources[0]?.out[0] as Panner;
    expect(g.pan.value).toBe(0.4);
    expect((g.out[0] as Gain).gain.value).toBe(0.5);
  });

  it('defers preloads made before the unlock', async () => {
    const f = fake();
    f.engine.preload(['ui-click']);
    expect(f.fetched).toEqual([]);
    f.engine.unlock();
    await flush();
    expect(f.fetched).toEqual(['/a/sfx/ui-click.wav']);
  });

  it('starts, retunes and stops loops, even ones stopped while loading', async () => {
    const f = fake();
    f.engine.unlock();
    f.engine.loop('drill-loop', 0.4);
    await flush();
    expect(live(f.sources)).toHaveLength(1);
    expect(live(f.sources)[0]?.loop).toBe(true);
    f.engine.loop('drill-loop', 0.2);
    expect(f.sources).toHaveLength(1);
    f.engine.loop('drill-loop', 0);
    expect(live(f.sources)).toHaveLength(0);

    f.hold('/a/sfx/siren-loop.wav');
    f.engine.loop('siren-loop', 0.3);
    f.engine.loop('siren-loop', 0);
    f.release('/a/sfx/siren-loop.wav');
    await flush();
    expect(live(f.sources)).toHaveLength(0);
  });

  it('starts loops asked for before the unlock', async () => {
    const f = fake();
    f.engine.loop('alarm-loop', 0.2);
    f.engine.unlock();
    await flush();
    expect(live(f.sources)).toHaveLength(1);
    f.engine.stopLoops();
    expect(live(f.sources)).toHaveLength(0);
  });
});

/** An engine that records calls instead of making sound. */
function recorder(): AudioEngine & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    unlock: () => log.push('unlock'),
    setVolume: () => undefined,
    setMuted: () => undefined,
    music: (g) => log.push(`music:${String(g)}`),
    play: (c) => log.push(`play:${c.name}`),
    loop: (n, g) => log.push(`loop:${n}:${g}`),
    stopLoops: () => log.push('stopLoops'),
    preload: () => log.push('preload'),
    volume: 80,
    muted: false,
  };
}

describe('createRunSound', () => {
  const view = (): RunView =>
    getView(createRun(building1(), { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));

  it('preloads, starts the infiltrate track and plays event cues', () => {
    const e = recorder();
    const s = createRunSound(e, building1());
    expect(e.log).toEqual(['preload', 'music:infiltrate']);
    s.frame([{ type: 'drill-start' }], view());
    expect(e.log).toContain('play:drill-start');
  });

  it('tells the engine about loop changes only, silences them while paused', () => {
    const e = recorder();
    const s = createRunSound(e, building1());
    const v = view();
    const drilling = { ...v, vault: { ...v.vault, drillTicks: 5 } };
    s.frame([], drilling);
    s.frame([], drilling);
    expect(e.log.filter((l) => l.startsWith('loop:'))).toEqual(['loop:drill-loop:0.45']);
    s.setPaused(true);
    s.frame([], drilling);
    expect(e.log.at(-1)).toBe('loop:drill-loop:0');
    s.setPaused(false);
    s.frame([], drilling);
    s.stop();
    expect(e.log.at(-1)).toBe('loop:drill-loop:0');
  });

  it('moves to the getaway track once the vault opens, and back on a restart', () => {
    const e = recorder();
    const s = createRunSound(e, building1());
    const v = view();
    const open = { ...v, tick: 500, vault: { ...v.vault, open: true } };
    s.frame([], open);
    s.frame([], open);
    expect(e.log.filter((l) => l === 'music:getaway')).toHaveLength(1);
    s.frame([], v);
    expect(e.log.at(-1)).toBe('music:infiltrate');
  });
});
