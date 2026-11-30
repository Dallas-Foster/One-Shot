// Small offline synthesis kit for the generated music and sound effects: oscillators, envelopes,
// filters, a feedback echo and a Schroeder reverb. Everything renders to Float32Array at SR.
import { makeRand } from '../lib/rng';

export const SR = 22050;
const TAU = Math.PI * 2;

export type Buf = Float32Array;

export function buf(seconds: number): Buf {
  return new Float32Array(Math.max(1, Math.round(seconds * SR)));
}

export function midi(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

/** Render seconds of fn(t, i) into a buffer. */
export function render(seconds: number, fn: (t: number, i: number) => number): Buf {
  const out = buf(seconds);
  for (let i = 0; i < out.length; i++) out[i] = fn(i / SR, i);
  return out;
}

/** Add src into dst at a sample offset; with wrap, overflow continues at the start (loops). */
export function mixInto(dst: Buf, src: Buf, offset: number, gain = 1, wrap = false): void {
  for (let i = 0; i < src.length; i++) {
    let j = offset + i;
    if (j >= dst.length) {
      if (!wrap) break;
      j %= dst.length;
    }
    dst[j] = (dst[j] ?? 0) + (src[i] ?? 0) * gain;
  }
}

export function concat(...parts: Buf[]): Buf {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Scale so the peak sits at `peak`, soft-clipping anything hot first. */
export function normalize(b: Buf, peak = 0.89): Buf {
  let max = 0;
  for (const v of b) max = Math.max(max, Math.abs(v));
  if (max === 0) return b;
  for (let i = 0; i < b.length; i++) b[i] = ((b[i] ?? 0) / max) * peak;
  return b;
}

export function softClip(b: Buf, drive = 1): Buf {
  for (let i = 0; i < b.length; i++) b[i] = Math.tanh((b[i] ?? 0) * drive);
  return b;
}

/** Fade the first and last ms milliseconds to avoid clicks. */
export function fades(b: Buf, inMs = 2, outMs = 8): Buf {
  const a = Math.min(b.length, Math.round((inMs / 1000) * SR));
  const z = Math.min(b.length, Math.round((outMs / 1000) * SR));
  for (let i = 0; i < a; i++) b[i] = (b[i] ?? 0) * (i / a);
  for (let i = 0; i < z; i++) b[b.length - 1 - i] = (b[b.length - 1 - i] ?? 0) * (i / z);
  return b;
}

// ── Oscillators (phase in cycles) ───────────────────────────────────────────

function polyBlep(t: number, dt: number): number {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

export class Osc {
  private phase: number;
  constructor(phase = 0) {
    this.phase = phase;
  }
  /** Advance by one sample at freq and return the waveform value. */
  next(freq: number, wave: 'sine' | 'saw' | 'square' | 'tri', pw = 0.5): number {
    const dt = Math.min(0.5, Math.abs(freq) / SR);
    const p = this.phase;
    this.phase = (p + dt) % 1;
    switch (wave) {
      case 'sine':
        return Math.sin(TAU * p);
      case 'saw':
        return 2 * p - 1 - polyBlep(p, dt);
      case 'square': {
        let v = p < pw ? 1 : -1;
        v += polyBlep(p, dt);
        v -= polyBlep((p + 1 - pw) % 1, dt);
        return v;
      }
      case 'tri':
        return 1 - 4 * Math.abs(Math.round(p - 0.25) - (p - 0.25));
    }
  }
}

export function noiseGen(seed: number): () => number {
  const r = makeRand(seed);
  return () => r() * 2 - 1;
}

// ── Envelopes ───────────────────────────────────────────────────────────────

/** Exponential decay reaching 1/1000 (−60 dB) after `t60` seconds. */
export function decay(t: number, t60: number): number {
  return Math.exp((-6.9 * t) / Math.max(1e-4, t60));
}

/** Attack-decay-sustain-release; gate is how long the note is held. */
export function adsr(t: number, gate: number, a: number, d: number, s: number, r: number): number {
  if (t < a) return t / a;
  if (t < a + d) return 1 - (1 - s) * ((t - a) / d);
  if (t < gate) return s;
  return s * Math.max(0, 1 - (t - gate) / r);
}

// ── Filters ─────────────────────────────────────────────────────────────────

/** Zero-delay-feedback (TPT) state-variable filter: stable at any cutoff. Low, band, high outputs. */
export class Svf {
  private ic1 = 0;
  private ic2 = 0;
  private lastCutoff = -1;
  private lastQ = -1;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  private k = 1;
  process(x: number, cutoff: number, q = 0.7): { low: number; band: number; high: number } {
    if (cutoff !== this.lastCutoff || q !== this.lastQ) {
      this.lastCutoff = cutoff;
      this.lastQ = q;
      const g = Math.tan((Math.PI * Math.min(Math.max(cutoff, 10), SR * 0.45)) / SR);
      this.k = 1 / Math.max(0.3, q);
      this.a1 = 1 / (1 + g * (g + this.k));
      this.a2 = g * this.a1;
      this.a3 = g * this.a2;
    }
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    return { low: v2, band: v1, high: x - this.k * v1 - v2 };
  }
}

export class OnePole {
  private y = 0;
  lp(x: number, cutoff: number): number {
    const a = 1 - Math.exp((-TAU * cutoff) / SR);
    this.y += a * (x - this.y);
    return this.y;
  }
  hp(x: number, cutoff: number): number {
    return x - this.lp(x, cutoff);
  }
}

export function lowpass(b: Buf, cutoff: number, q = 0.7): Buf {
  const f = new Svf();
  for (let i = 0; i < b.length; i++) b[i] = f.process(b[i] ?? 0, cutoff, q).low;
  return b;
}

export function highpass(b: Buf, cutoff: number, q = 0.7): Buf {
  const f = new Svf();
  for (let i = 0; i < b.length; i++) b[i] = f.process(b[i] ?? 0, cutoff, q).high;
  return b;
}

export function bandpass(b: Buf, cutoff: number, q = 2): Buf {
  const f = new Svf();
  for (let i = 0; i < b.length; i++) b[i] = f.process(b[i] ?? 0, cutoff, q).band;
  return b;
}

// ── Space ───────────────────────────────────────────────────────────────────

/** Feedback echo; the tail is kept inside the buffer (or wrapped for loops). */
export function echo(b: Buf, seconds: number, feedback: number, mix: number, wrap = false): Buf {
  const d = Math.max(1, Math.round(seconds * SR));
  const line = new Float32Array(d);
  const passes = wrap ? 2 : 1;
  const out = Float32Array.from(b);
  let w = 0;
  for (let p = 0; p < passes; p++)
    for (let i = 0; i < b.length; i++) {
      const delayed = line[w] ?? 0;
      line[w] = (p === 0 ? (b[i] ?? 0) : 0) + delayed * feedback;
      w = (w + 1) % d;
      out[i] = (out[i] ?? 0) + delayed * mix;
    }
  return out;
}

/** Small Schroeder reverb (4 combs + 2 allpasses). */
export function reverb(b: Buf, size = 1, mix = 0.25, wrap = false): Buf {
  const combs = [1116, 1188, 1277, 1356].map((n) => Math.round((n * size * SR) / 44100));
  const out = new Float32Array(b.length);
  const passes = wrap ? 2 : 1;
  for (const len of combs) {
    const line = new Float32Array(len);
    let w = 0;
    let lp = 0;
    for (let p = 0; p < passes; p++)
      for (let i = 0; i < b.length; i++) {
        const y = line[w] ?? 0;
        lp = y * 0.7 + lp * 0.3;
        line[w] = (p === 0 ? (b[i] ?? 0) : 0) + lp * 0.8;
        w = (w + 1) % len;
        out[i] = (out[i] ?? 0) + y * 0.25;
      }
  }
  for (const len of [556, 441].map((n) => Math.round((n * size * SR) / 44100))) {
    const line = new Float32Array(len);
    let w = 0;
    for (let i = 0; i < out.length; i++) {
      const y = line[w] ?? 0;
      const x = out[i] ?? 0;
      line[w] = x + y * 0.5;
      out[i] = y - x * 0.5;
      w = (w + 1) % len;
    }
  }
  for (let i = 0; i < b.length; i++) out[i] = (b[i] ?? 0) * (1 - mix) + (out[i] ?? 0) * mix;
  return out;
}
