// Sound effects, all synthesised (no recordings, no console sounds). Names match the SimEvents and
// UI moments in docs/spec-client.md (Audio): footsteps, doors, dial clicks, drill, alarm stinger,
// sirens, gadget sounds, plus pickups, guard reactions and UI blips. *-loop files loop cleanly.
import {
  Osc,
  Svf,
  adsr,
  bandpass,
  concat,
  decay,
  fades,
  highpass,
  lowpass,
  midi,
  render,
  reverb,
  type Buf,
} from './dsp';
import { kick, pluck } from './instruments';
import { clank, mixed, noise, noiseBurst, seqTones, siren, step, tone } from './sfx-voices';

export { finishSfx, loopify, resetSfxSeeds } from './sfx-voices';

export const SFX: Readonly<Record<string, () => Buf>> = {
  'footstep-sneak': () => lowpass(step(0.2, 0.6), 1500),
  'footstep-walk-1': () => step(0.6, 1),
  'footstep-walk-2': () => step(0.55, 1.15),
  'footstep-run-1': () => step(1, 1.2),
  'footstep-run-2': () => step(0.95, 1.35),
  'door-open': () =>
    concat(
      noiseBurst(0.05, 2500, 3, 0.03),
      mixed(clank(320, 0.3), noiseBurst(0.35, 600, 1, 0.3), 0.6),
    ),
  'door-keycard': () =>
    concat(
      seqTones(
        [
          [84, 0.06],
          [91, 0.09],
        ],
        'sine',
      ),
      clank(260, 0.25),
    ),
  'keycard-pickup': () =>
    seqTones(
      [
        [81, 0.05],
        [88, 0.12],
      ],
      'tri',
    ),
  'glass-cut': () => {
    const o = new Osc();
    const n = noise();
    return render(
      1.6,
      (t) =>
        (o.next(2600 + 600 * Math.sin(t * 9), 'sine') * 0.25 + n() * 0.15) *
        adsr(t, 1.5, 0.05, 0.1, 0.8, 0.1) *
        (0.6 + 0.4 * Math.sin(t * 23)),
    );
  },
  'glass-pop': () => mixed(noiseBurst(0.3, 5000, 1.5, 0.15), tone(3400, 0.25, 'sine', 0.12), 0.5),
  'loot-cash': () =>
    concat(
      highpass(noiseBurst(0.12, 3500, 1, 0.08), 1500),
      highpass(noiseBurst(0.12, 3000, 1, 0.08), 1500),
    ),
  'loot-bonds': () => highpass(noiseBurst(0.3, 2500, 0.8, 0.2), 900),
  'loot-gold': () => mixed(clank(1200, 0.5), clank(1530, 0.45), 0.7),
  'bag-thump': () => lowpass(step(1, 0.5), 600),
  'dial-click': () =>
    mixed(highpass(noiseBurst(0.02, 4000, 4, 0.006), 2000), tone(1800, 0.03, 'tri', 0.01), 0.5),
  'dial-correct': () => concat(clank(420, 0.12), tone(midi(79), 0.12, 'tri', 0.08)),
  'dial-lockout': () => mixed(tone(110, 0.45, 'square', 0.4), clank(180, 0.4), 0.6),
  'drill-start': () => {
    const o = new Osc();
    return render(
      0.8,
      (t) => o.next(80 + 700 * Math.min(1, t / 0.6), 'saw') * Math.min(1, t / 0.05) * 0.6,
    );
  },
  'drill-loop': () => {
    const o = new Osc();
    const n = noise();
    // One second holds whole cycles of both 780 Hz and the 13 Hz grind.
    return render(
      1,
      (t) =>
        (o.next(780, 'saw') * 0.5 + n() * 0.2) * (0.75 + 0.25 * Math.sin(2 * Math.PI * 13 * t)),
    );
  },
  'vault-open': () =>
    reverb(
      concat(
        clank(140, 0.4),
        clank(100, 0.4),
        mixed(noiseBurst(1.2, 400, 0.7, 1.0), kick({ len: 1, tone: 40 }), 0.8),
      ),
      1.2,
      0.3,
    ),
  'alarm-stinger': () =>
    reverb(
      mixed(
        seqTones(
          [
            [74, 0.12],
            [74, 0.12],
            [86, 0.5],
          ],
          'square',
        ),
        kick({ punch: 1.5, len: 0.6 }),
        0.8,
      ),
      1,
      0.3,
    ),
  'alarm-loop': () => {
    const o = new Osc();
    return render(1, (t) => o.next(t % 0.5 < 0.25 ? 960 : 760, 'square', 0.5) * 0.4);
  },
  'siren-loop': () => siren(4, 620, 1150, 0.5),
  'siren-pass': () => {
    const b = siren(3, 650, 1100, 1.2);
    for (let i = 0; i < b.length; i++) b[i] = (b[i] ?? 0) * Math.sin((Math.PI * i) / b.length);
    return b;
  },
  'guard-suspicious': () =>
    seqTones(
      [
        [76, 0.08],
        [79, 0.14],
      ],
      'tri',
    ),
  'guard-alert': () =>
    reverb(
      seqTones(
        [
          [84, 0.06],
          [91, 0.25],
        ],
        'square',
      ),
      0.8,
      0.25,
    ),
  'guard-lost': () =>
    seqTones(
      [
        [79, 0.1],
        [74, 0.2],
      ],
      'tri',
    ),
  'camera-alarm': () =>
    concat(
      tone(1320, 0.12, 'square', 0.2),
      render(0.06, () => 0),
      tone(1320, 0.12, 'square', 0.2),
    ),
  'heat-up': () => tone(midi(57), 0.25, 'tri', 0.2),
  'police-clock': () =>
    concat(tone(midi(45), 0.3, 'square', 0.3), tone(midi(44), 0.4, 'square', 0.4)),
  'gadget-select': () => tone(midi(88), 0.05, 'tri', 0.04),
  'decoy-throw': () => {
    const n = noise();
    const f = new Svf();
    return render(
      0.35,
      (t) => f.process(n(), 600 + 2400 * (t / 0.35), 2).band * Math.sin((Math.PI * t) / 0.35) * 0.8,
    );
  },
  'decoy-radio': () => {
    const n = noise();
    const o = new Osc();
    return bandpass(
      render(
        2,
        (t) =>
          (n() * 0.5 + o.next(220 + 80 * Math.sin(t * 7), 'saw') * 0.4) *
          (Math.sin(t * 17) > -0.2 ? 1 : 0.1),
      ),
      1500,
      1.2,
    );
  },
  'emp-pulse': () => {
    const o = new Osc();
    return reverb(
      render(0.9, (t) => o.next(1800 * Math.exp(-t * 5) + 60, 'saw') * decay(t, 0.8) * 0.7),
      1.2,
      0.35,
    );
  },
  'smoke-hiss': () => {
    const n = noise();
    return lowpass(
      highpass(
        render(1.5, (t) => n() * adsr(t, 1.2, 0.05, 0.2, 0.7, 0.3)),
        1200,
      ),
      7000,
    );
  },
  'cutter-zip': () => {
    const o = new Osc();
    return render(0.4, (t) => o.next(1200 + 2000 * (t / 0.4), 'square', 0.2) * decay(t, 0.5) * 0.3);
  },
  escape: () =>
    reverb(
      concat(...[67, 71, 74, 79].map((m) => fades(pluck(midi(m), 0.18, 0.6), 1, 20))),
      1,
      0.25,
    ),
  caught: () =>
    reverb(
      seqTones(
        [
          [67, 0.2],
          [63, 0.2],
          [58, 0.6],
        ],
        'square',
      ),
      1,
      0.3,
    ),
  'ui-click': () => tone(midi(84), 0.03, 'tri', 0.02),
  'ui-confirm': () =>
    seqTones(
      [
        [79, 0.05],
        [86, 0.1],
      ],
      'tri',
    ),
  'ui-back': () =>
    seqTones(
      [
        [79, 0.05],
        [72, 0.1],
      ],
      'tri',
    ),
};
