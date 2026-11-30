// Step sequencer for the three music loops. A song places one-shot voices on a 16-step grid per
// bar with optional swing, across three buses (drums, bass, music) that get their own space and
// are summed, soft-limited and normalised. Tails wrap round to the start so each loop is seamless.
import { SR, buf, mixInto, normalize, reverb, softClip, type Buf } from './dsp';

export type Bus = 'drums' | 'bass' | 'music';

export class Seq {
  readonly bars: number;
  readonly swing: number; // 0.5 = straight; ~0.6 = garage shuffle on the off 16ths
  readonly stepSec: number;
  readonly total: number;
  private buses: Record<Bus, Buf>;

  constructor(bpm: number, bars: number, swing = 0.5) {
    this.bars = bars;
    this.swing = swing;
    this.stepSec = 60 / bpm / 4;
    this.total = Math.round(bars * 16 * this.stepSec * SR);
    this.buses = {
      drums: new Float32Array(this.total),
      bass: new Float32Array(this.total),
      music: new Float32Array(this.total),
    };
  }

  /** Sample offset of a step (0–15) in a bar, with swing applied to odd steps. */
  offset(bar: number, step: number): number {
    const pair = Math.floor(step / 2);
    const odd = step % 2 === 1;
    const t = (bar * 16 + pair * 2) * this.stepSec + (odd ? 2 * this.stepSec * this.swing : 0);
    return Math.round(t * SR);
  }

  /** Seconds covered by n steps. */
  steps(n: number): number {
    return n * this.stepSec;
  }

  hit(bus: Bus, voice: Buf, bar: number, step: number, gain = 1): void {
    mixInto(this.buses[bus], voice, this.offset(bar % this.bars, step), gain, true);
  }

  /** Place a voice on every step marked in a 16-character pattern ('x' full, '1'–'9' softer). */
  pattern(bus: Bus, voice: () => Buf, bar: number, pat: string, gain = 1): void {
    for (let s = 0; s < 16; s++) {
      const c = pat[s] ?? '.';
      if (c === '.' || c === ' ') continue;
      const v = c === 'x' ? 1 : Number(c) / 10;
      this.hit(bus, voice(), bar, s, gain * v);
    }
  }

  mixdown(space: { drums: number; music: number }): Buf {
    const d = reverb(this.buses.drums, 0.6, space.drums, true);
    const m = reverb(this.buses.music, 1.1, space.music, true);
    const out = buf(this.total / SR);
    const len = Math.min(out.length, this.total);
    for (let i = 0; i < len; i++)
      out[i] = (d[i] ?? 0) * 0.9 + (this.buses.bass[i] ?? 0) * 0.6 + (m[i] ?? 0) * 0.8;
    return normalize(softClip(normalize(out, 1), 1.5), 0.89);
  }
}

export type SongDef = {
  name: 'menu' | 'infiltrate' | 'getaway';
  bpm: number;
  bars: number;
  swing: number;
  space: { drums: number; music: number };
  write(s: Seq): void;
};

export function renderSong(def: SongDef): Buf {
  const s = new Seq(def.bpm, def.bars, def.swing);
  def.write(s);
  return s.mixdown(def.space);
}
