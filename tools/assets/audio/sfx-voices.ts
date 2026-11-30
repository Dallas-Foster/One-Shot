// Building blocks for the sound effects: footsteps, tones, noise bursts, metal clanks, sirens,
// plus the shared final pass (normalise, fades, seamless loops).
import {
  Osc,
  SR,
  Svf,
  concat,
  decay,
  fades,
  midi,
  mixInto,
  noiseGen,
  normalize,
  render,
  type Buf,
} from './dsp';

let s = 5000;
export const noise = (): (() => number) => noiseGen(s++);

/** Short filtered thump with grit: a shoe on a hard floor. */
export function step(weight: number, bright: number): Buf {
  const n = noise();
  const o = new Osc();
  const f = new Svf();
  return render(
    0.12,
    (t) =>
      (f.process(n(), 900 * bright, 1).band * 0.8 + o.next(90 + 40 * weight, 'sine') * 0.6) *
      decay(t, 0.05 + weight * 0.04) *
      (0.4 + weight * 0.6),
  );
}

export function tone(
  freq: number,
  len: number,
  wave: 'sine' | 'square' | 'tri' | 'saw' = 'sine',
  t60 = len,
): Buf {
  const o = new Osc();
  return render(len, (t) => o.next(freq, wave) * decay(t, t60) * Math.min(1, t / 0.003));
}

export function seqTones(
  notes: readonly [number, number][],
  wave: 'sine' | 'square' | 'tri' = 'square',
): Buf {
  return concat(...notes.map(([m, len]) => fades(tone(midi(m), len, wave, len * 1.5), 2, 10)));
}

export function noiseBurst(len: number, cutoff: number, q: number, t60: number): Buf {
  const n = noise();
  const f = new Svf();
  return render(len, (t) => f.process(n(), cutoff, q).band * decay(t, t60));
}

export function clank(freq: number, len: number): Buf {
  const parts = [1, 2.76, 5.4, 8.93].map((h) => ({ o: new Osc(), f: freq * h }));
  return render(
    len,
    (t) =>
      parts.reduce((acc, p, i) => acc + p.o.next(p.f, 'sine') * decay(t, len / (i + 1)), 0) * 0.4,
  );
}

export function siren(len: number, lo: number, hi: number, rate: number): Buf {
  const o = new Osc();
  const o2 = new Osc();
  return render(len, (t) => {
    const k = 0.5 - 0.5 * Math.cos(2 * Math.PI * rate * t);
    const f = lo + (hi - lo) * k;
    return (o.next(f, 'square', 0.4) * 0.5 + o2.next(f * 1.01, 'saw') * 0.3) * 0.6;
  });
}

/** Mix b over a (both from the start), b scaled by g. */
export function mixed(a: Buf, b: Buf, g: number): Buf {
  const out = new Float32Array(Math.max(a.length, b.length));
  out.set(a);
  mixInto(out, b, 0, g);
  return out;
}

/** Crossfade the last `seconds` into the start so the buffer loops without a click. */
export function loopify(b: Buf, seconds = 0.03): Buf {
  const k = Math.min(Math.floor(b.length / 4), Math.round(seconds * SR));
  const out = b.slice(0, b.length - k);
  for (let i = 0; i < k; i++) {
    const t = i / k;
    out[i] = (b[i] ?? 0) * t + (b[b.length - k + i] ?? 0) * (1 - t);
  }
  return out;
}

/** Final pass for every effect: loops get a crossfaded seam, one-shots get fades. */
export function finishSfx(name: string, b: Buf): Buf {
  return name.endsWith('-loop') ? normalize(loopify(b), 0.8) : fades(normalize(b, 0.85), 1, 12);
}

export function resetSfxSeeds(): void {
  s = 5000;
}
