// Web Audio wrapper (docs/spec-client.md, Audio): one looping track per screen group (menu,
// infiltrate, getaway), one-shot and looping SFX, a master volume from settings, and mutes that
// stack by reason (an ad on screen, a hidden tab). Browsers only allow sound after a gesture, so
// the context is made on the first unlock() (pointer or key); what was asked for before that
// starts then. Buffers are fetched and decoded on first use and cached; a one-shot whose buffer
// is not ready yet is dropped rather than played late.
// Graph: sources → (panner) → music | sfx bus → master → destination.
import type { Cue, LoopName, SfxName } from './cues';

export type MusicGroup = 'menu' | 'infiltrate' | 'getaway';
export type MuteReason = 'ad' | 'hidden';

/** Seconds: music crossfade, the time constant for gain changes, mute fade. */
export const MUSIC_FADE_S = 0.8;
const RAMP_S = 0.03;
export const MUSIC_GAIN = 0.55;
export const SFX_GAIN = 1;

// The slice of the Web Audio API this file uses (so tests can pass a fake context).
export type ParamLike = {
  value: number;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): unknown;
  cancelScheduledValues(startTime: number): unknown;
};
export type NodeLike = { connect(destination: NodeLike): unknown; disconnect(): void };
export type GainLike = NodeLike & { gain: ParamLike };
export type PannerLike = NodeLike & { pan: ParamLike };
export type SourceLike = NodeLike & {
  buffer: unknown;
  loop: boolean;
  start(when?: number): void;
  stop(when?: number): void;
};
export type ContextLike = {
  readonly currentTime: number;
  readonly destination: NodeLike;
  readonly state: string;
  resume(): Promise<void>;
  createGain(): GainLike;
  createStereoPanner(): PannerLike;
  createBufferSource(): SourceLike;
  decodeAudioData(data: ArrayBuffer): Promise<unknown>;
};

export type AudioDeps = {
  /** Make the context (called inside a gesture); null when Web Audio is unavailable. */
  makeContext(): ContextLike | null;
  fetchBytes(url: string): Promise<ArrayBuffer>;
  /** Folder holding music/ and sfx/ (ends with /). */
  baseUrl: string;
};

export type AudioEngine = {
  /** Call from a user gesture: makes or resumes the context and starts the wanted music. */
  unlock(): void;
  /** Master volume 0–100 (settings). */
  setVolume(percent: number): void;
  setMuted(reason: MuteReason, muted: boolean): void;
  /** Switch the music track (crossfade); null fades it out. The same group keeps playing. */
  music(group: MusicGroup | null): void;
  /** Play a one-shot now, if its buffer is ready. */
  play(cue: Cue): void;
  /** Start or retune (gain > 0) or stop (gain 0) a looping effect. */
  loop(name: LoopName, gain: number): void;
  stopLoops(): void;
  /** Fetch and decode effects ahead of use. */
  preload(names: readonly SfxName[]): void;
  readonly volume: number;
  readonly muted: boolean;
};

/** Perceptual master gain for a 0–100 volume: squared, so the slider feels even. */
export function volumeGain(percent: number): number {
  const v = Math.min(100, Math.max(0, percent)) / 100;
  return v * v;
}

type Playing = { src: SourceLike; gain: GainLike };

export function createAudio(d: AudioDeps): AudioEngine {
  let ctx: ContextLike | null = null;
  let master: GainLike | null = null;
  let musicBus: GainLike | null = null;
  let sfxBus: GainLike | null = null;
  let volume = 80;
  const mutes = new Set<MuteReason>();
  const buffers = new Map<string, Promise<unknown>>();
  const ready = new Map<string, unknown>();
  let wanted: MusicGroup | null = null;
  let track: { group: MusicGroup; playing: Playing | null } | null = null;
  const loops = new Map<LoopName, Playing>();
  let pendingLoops = new Map<LoopName, number>(); // what loop() last asked for, by name
  const toPreload = new Set<SfxName>(); // asked for before the context existed

  const target = (): number => (mutes.size > 0 ? 0 : volumeGain(volume));
  const ramp = (p: ParamLike, v: number, tc = RAMP_S): void => {
    if (ctx === null) return;
    p.cancelScheduledValues(ctx.currentTime);
    p.setTargetAtTime(v, ctx.currentTime, tc);
  };

  function load(path: string): Promise<unknown> {
    let p = buffers.get(path);
    if (p === undefined) {
      const c = ctx;
      p =
        c === null
          ? Promise.resolve(null)
          : d
              .fetchBytes(`${d.baseUrl}${path}`)
              .then((bytes) => c.decodeAudioData(bytes))
              .then((b) => {
                ready.set(path, b);
                return b;
              })
              .catch((err: unknown) => {
                console.warn(`audio ${path} unavailable:`, err);
                buffers.delete(path); // try again next time
                return null;
              });
      if (c !== null) buffers.set(path, p);
    }
    return p;
  }
  const sfxPath = (n: SfxName): string => `sfx/${n}.wav`;

  function start(buffer: unknown, bus: GainLike, gain: number, loop: boolean, pan = 0): Playing {
    const c = ctx as ContextLike;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = loop;
    const g = c.createGain();
    g.gain.value = gain;
    if (pan !== 0) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      src.connect(p);
      p.connect(g);
    } else {
      src.connect(g);
    }
    g.connect(bus);
    src.start();
    return { src, gain: g };
  }
  function fadeOutAndStop(p: Playing, seconds: number): void {
    if (ctx === null) return;
    ramp(p.gain.gain, 0, seconds / 4);
    p.src.stop(ctx.currentTime + seconds);
  }

  function applyMusic(): void {
    if (ctx === null || musicBus === null) return;
    if (track?.group === wanted) return;
    if (track?.playing) fadeOutAndStop(track.playing, MUSIC_FADE_S);
    track = wanted === null ? null : { group: wanted, playing: null };
    if (wanted === null) return;
    const group = wanted;
    void load(`music/${group}.wav`).then((buffer) => {
      if (buffer === null || track?.group !== group || track.playing !== null) return;
      if (ctx === null || musicBus === null) return;
      const p = start(buffer, musicBus, 0, true);
      ramp(p.gain.gain, 1, MUSIC_FADE_S / 4);
      track.playing = p;
    });
  }

  function setLoop(name: LoopName, gain: number): void {
    const on = loops.get(name);
    if (gain <= 0) {
      if (on !== undefined) fadeOutAndStop(on, 0.2);
      loops.delete(name);
      return;
    }
    if (on !== undefined) return ramp(on.gain.gain, gain, 0.1);
    void load(sfxPath(name)).then((buffer) => {
      const now = pendingLoops.get(name) ?? 0; // it may have been retuned or stopped meanwhile
      if (buffer === null || loops.has(name) || now <= 0 || sfxBus === null) return;
      loops.set(name, start(buffer, sfxBus, now, true));
    });
  }

  return {
    unlock() {
      if (ctx === null) {
        const c = d.makeContext();
        if (c === null) return;
        ctx = c;
        master = c.createGain();
        master.gain.value = target();
        master.connect(c.destination);
        musicBus = c.createGain();
        musicBus.gain.value = MUSIC_GAIN;
        musicBus.connect(master);
        sfxBus = c.createGain();
        sfxBus.gain.value = SFX_GAIN;
        sfxBus.connect(master);
        applyMusic();
        for (const [name, gain] of pendingLoops) setLoop(name, gain);
        for (const n of toPreload) void load(sfxPath(n));
        toPreload.clear();
      }
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    },
    setVolume(percent) {
      volume = Math.min(100, Math.max(0, percent));
      if (master !== null) ramp(master.gain, target());
    },
    setMuted(reason, muted) {
      if (muted) mutes.add(reason);
      else mutes.delete(reason);
      if (master !== null) ramp(master.gain, target());
    },
    music(group) {
      wanted = group;
      applyMusic();
    },
    play(cue) {
      if (ctx === null || sfxBus === null || mutes.size > 0 || cue.gain <= 0) return;
      const path = sfxPath(cue.name);
      const buffer = ready.get(path);
      if (buffer === undefined) {
        void load(path); // ready for the next one
        return;
      }
      start(buffer, sfxBus, cue.gain, false, cue.pan);
    },
    loop(name, gain) {
      const next = new Map(pendingLoops);
      if (gain > 0) next.set(name, gain);
      else next.delete(name);
      pendingLoops = next;
      if (ctx !== null) setLoop(name, gain);
    },
    stopLoops() {
      for (const name of [...pendingLoops.keys(), ...loops.keys()]) this.loop(name, 0);
    },
    preload(names) {
      for (const n of names) {
        if (ctx === null) toPreload.add(n);
        else void load(sfxPath(n));
      }
    },
    get volume() {
      return volume;
    },
    get muted() {
      return mutes.size > 0;
    },
  };
}
