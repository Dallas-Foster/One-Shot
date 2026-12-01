// Synthesised instrument voices for the music loops: 2000s drum & bass / UK garage kit, sub and
// reese basses, organ and electric-piano stabs, pads, plucks, a formant "vocal" chop and a
// siren-ish lead.
// Each returns a dry one-shot buffer; the sequencer mixes them.
import { Osc, Svf, OnePole, adsr, decay, noiseGen, render, softClip, type Buf } from './dsp';

let seed = 1000;
const nextSeed = (): number => seed++;

export function kick(o: { punch?: number; len?: number; tone?: number } = {}): Buf {
  const osc = new Osc();
  const len = o.len ?? 0.45;
  const tone = o.tone ?? 48;
  return softClip(
    render(len, (t) => {
      const f = tone + 150 * (o.punch ?? 1) * Math.exp(-t * 38);
      const click = t < 0.004 ? (1 - t / 0.004) * 0.6 : 0;
      return (osc.next(f, 'sine') * decay(t, len) + click) * 1.4;
    }),
    1.2,
  );
}

export function snare(o: { tone?: number; len?: number; snap?: number } = {}): Buf {
  const n = noiseGen(nextSeed());
  const a = new Osc();
  const b = new Osc();
  const f = new Svf();
  const len = o.len ?? 0.22;
  return render(len + 0.05, (t) => {
    const body =
      (a.next(o.tone ?? 185, 'sine') * 0.6 + b.next((o.tone ?? 185) * 1.7, 'sine') * 0.3) *
      decay(t, 0.09);
    const hiss = f.process(n(), 3800, 0.8).high * decay(t, len) * (o.snap ?? 0.9);
    return body + hiss;
  });
}

export function clap(): Buf {
  const n = noiseGen(nextSeed());
  const f = new Svf();
  return render(0.3, (t) => {
    const bursts = [0, 0.011, 0.022].reduce(
      (s, at) => s + (t >= at ? decay(t - at, at === 0.022 ? 0.22 : 0.02) : 0),
      0,
    );
    return f.process(n(), 1300, 1.6).band * bursts * 1.6;
  });
}

/** Metallic hat: inharmonic square partials through a high-pass. */
export function hat(open = false, bright = 1): Buf {
  const partials = [205, 304, 369, 522, 540, 800].map((f) => ({
    o: new Osc(),
    f: f * 1.7 * bright,
  }));
  const n = noiseGen(nextSeed());
  const f = new Svf();
  const len = open ? 0.32 : 0.05;
  return render(len + 0.02, (t) => {
    const metal = partials.reduce((s, p) => s + p.o.next(p.f, 'square'), 0) / partials.length;
    return f.process(metal * 0.6 + n() * 0.5, 5200, 0.9).high * decay(t, len) * 1.5;
  });
}

export function ride(): Buf {
  const partials = [415, 589, 777, 1045, 1430].map((f) => ({ o: new Osc(), f }));
  const n = noiseGen(nextSeed());
  const f = new Svf();
  return render(0.9, (t) => {
    const metal = partials.reduce((s, p) => s + p.o.next(p.f * 2.1, 'square'), 0) / partials.length;
    return (
      f.process(metal * 0.5 + n() * 0.25, 5000, 1.2).high *
      (decay(t, 0.9) * 0.6 + decay(t, 0.04) * 0.4) *
      0.9
    );
  });
}

export function crash(): Buf {
  const n = noiseGen(nextSeed());
  const f = new Svf();
  const g = new OnePole();
  return render(1.8, (t) => g.lp(f.process(n(), 6000, 0.6).high, 9000) * decay(t, 1.7) * 0.6);
}

export function shaker(): Buf {
  const n = noiseGen(nextSeed());
  const f = new Svf();
  return render(
    0.08,
    (t) => f.process(n(), 6500, 2).band * Math.min(1, t / 0.01) * decay(t, 0.06) * 0.8,
  );
}

export function rim(): Buf {
  const o = new Osc();
  return render(0.06, (t) => o.next(1700, 'tri') * decay(t, 0.03) * 0.7);
}

export function sub(freq: number, len: number): Buf {
  const o = new Osc();
  return softClip(
    render(len + 0.05, (t) => o.next(freq, 'sine') * adsr(t, len, 0.005, 0.05, 0.9, 0.05) * 0.9),
    1.4,
  );
}

/** Reese: detuned saws through a moving low-pass, slightly driven. */
export function reese(
  freq: number,
  len: number,
  o: { cutoff?: number; lfo?: number; drive?: number } = {},
): Buf {
  const oscs = [0.993, 1, 1.008].map((detune, i) => ({ o: new Osc(i / 3), detune }));
  const subOsc = new Osc();
  const f = new Svf();
  const cutoff = o.cutoff ?? 700;
  return softClip(
    render(len + 0.06, (t) => {
      const raw = oscs.reduce((s, v) => s + v.o.next(freq * v.detune, 'saw'), 0) / 3;
      const c = cutoff * (1 + 0.6 * Math.sin(2 * Math.PI * (o.lfo ?? 0.5) * t));
      const v = f.process(raw, c, 1.2).low + subOsc.next(freq / 2, 'sine') * 0.5;
      return v * adsr(t, len, 0.01, 0.1, 0.85, 0.05);
    }),
    o.drive ?? 1.6,
  );
}

/** Organ stab: additive sine drawbars with a quick decay and key click. */
export function organ(notes: readonly number[], len = 0.22): Buf {
  const voices = notes.flatMap((f) =>
    [1, 2, 3, 4, 6].map((h, i) => ({
      o: new Osc(),
      f: f * h,
      g: [1, 0.6, 0.35, 0.25, 0.12][i] ?? 0,
    })),
  );
  const norm = 1 / notes.length / 2;
  return render(len + 0.1, (t) => {
    const env = adsr(t, len, 0.003, 0.08, 0.55, 0.08);
    const click = t < 0.003 ? 0.3 : 0;
    return (voices.reduce((s, v) => s + v.o.next(v.f, 'sine') * v.g, 0) * norm + click) * env;
  });
}

/**
 * Electric-piano chord stab: a sine fundamental with octave partials only (2nd and 4th, the 4th a
 * short tine strike), so stacked 9th chords stay sweet; no 3rd-harmonic fifths to clash.
 */
export function keys(notes: readonly number[], len = 0.22): Buf {
  const voices = notes.map((f) => ({ a: new Osc(), b: new Osc(), c: new Osc(), f }));
  const norm = 1 / notes.length / 1.6;
  const tone = new OnePole();
  return render(len + 0.25, (t) => {
    const env = adsr(t, len, 0.004, 0.18, 0.5, 0.22);
    const bark = Math.exp(-t * 9);
    const tine = Math.exp(-t * 28);
    const raw = voices.reduce(
      (s, v) =>
        s +
        v.a.next(v.f, 'sine') +
        v.b.next(v.f * 2, 'sine') * (0.12 + 0.3 * bark) +
        v.c.next(v.f * 4, 'sine') * 0.18 * tine,
      0,
    );
    return tone.lp(raw * norm * env, 3200);
  });
}

/**
 * Soft bell: a sine with a little of its 2nd and 3rd harmonics, struck and left to ring. Pure
 * integer partials and no pitch bend, so it sits exactly on the note.
 */
export function bell(freq: number, len = 0.6): Buf {
  const a = new Osc();
  const b = new Osc();
  const c = new Osc();
  return render(len + 0.4, (t) => {
    const ring = Math.exp(-t * 3.2);
    const shine = Math.exp(-t * 11);
    const attack = Math.min(1, t / 0.004);
    return (
      (a.next(freq, 'sine') +
        b.next(freq * 2, 'sine') * 0.28 * shine +
        c.next(freq * 3, 'sine') * 0.1 * shine) *
      ring *
      attack *
      0.7
    );
  });
}

export function pad(notes: readonly number[], len: number, cutoff = 1400): Buf {
  const voices = notes.flatMap((f) => [0.996, 1.004].map((d) => ({ o: new Osc(), f: f * d })));
  const filt = new Svf();
  return render(len + 0.6, (t) => {
    const raw = voices.reduce((s, v) => s + v.o.next(v.f, 'saw'), 0) / voices.length;
    return (
      filt.process(raw, cutoff, 0.8).low * adsr(t, len, Math.min(0.8, len / 3), 0.3, 0.8, 0.6) * 0.8
    );
  });
}

/** Karplus–Strong plucked string. */
export function pluck(freq: number, len = 0.6, bright = 0.5): Buf {
  const n = noiseGen(nextSeed());
  const period = Math.max(2, Math.round(22050 / freq));
  const line = Float32Array.from({ length: period }, () => n());
  let i = 0;
  return render(len, (t) => {
    const a = line[i % period] ?? 0;
    const b = line[(i + 1) % period] ?? 0;
    line[i % period] = (a * (1 - bright) + b * bright) * 0.996;
    i++;
    return a * decay(t, len);
  });
}

/** "Oh"/"ah" vocal chop: saw through two formant band-passes with a little pitch scoop. */
export function vox(freq: number, len: number, vowel: 'oh' | 'ah' = 'oh'): Buf {
  const o = new Osc();
  const f1 = new Svf();
  const f2 = new Svf();
  const [a, b] = vowel === 'oh' ? [520, 900] : [800, 1250];
  return render(len + 0.08, (t) => {
    const scoop = 1 - 0.04 * Math.exp(-t * 30);
    const v = o.next(freq * scoop * (1 + 0.004 * Math.sin(2 * Math.PI * 5.5 * t)), 'saw');
    return (
      (f1.process(v, a, 6).band + f2.process(v, b, 6).band * 0.7) *
      adsr(t, len, 0.02, 0.1, 0.8, 0.08) *
      0.9
    );
  });
}

/** Square lead with vibrato and portamento between two pitches (siren-like phrasing). */
export function lead(from: number, to: number, len: number, glide = 0.3): Buf {
  const o = new Osc();
  const f = new Svf();
  return render(len + 0.05, (t) => {
    const k = Math.min(1, t / Math.max(0.001, glide * len));
    const freq = from + (to - from) * k * k * (3 - 2 * k);
    const v = o.next(freq * (1 + 0.012 * Math.sin(2 * Math.PI * 6 * t)), 'square', 0.35);
    return f.process(v, 2600, 0.9).low * adsr(t, len, 0.01, 0.05, 0.8, 0.05) * 0.5;
  });
}

/** Sonar-style ping. */
export function ping(freq: number): Buf {
  const o = new Osc();
  return render(1.2, (t) => o.next(freq, 'sine') * decay(t, 1.1) * Math.min(1, t / 0.004) * 0.6);
}

/** Vinyl crackle bed. */
export function crackle(seconds: number, density = 0.0015): Buf {
  const n = noiseGen(nextSeed());
  const f = new OnePole();
  return render(seconds, () => {
    const pop = Math.abs(n()) < density ? n() * 0.6 : 0;
    return f.hp(pop + n() * 0.004, 1500);
  });
}

/** Reset the noise seed so each build renders identical files. */
export function resetSeeds(): void {
  seed = 1000;
}
