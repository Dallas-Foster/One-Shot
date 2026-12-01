// The three loops (docs/build-plan.md section 14: 2000s drum and bass / UK garage feel):
//   menu       — 2-step UK garage, 132 BPM, F minor: shuffled hats, electric-piano stabs, sub,
//                soft bells on chord tones (they replaced brassy vocal chops).
//   infiltrate — minimal rolling drum & bass, 172 BPM, A minor: sparse break, reese, sonar pings.
//   getaway    — full-tilt drum & bass, 174 BPM, D minor: busy break, driving reese, siren lead.
// Eight bars each, all original patterns and synthesis.
import { midi } from './dsp';
import {
  bell,
  clap,
  crackle,
  crash,
  hat,
  kick,
  lead,
  keys,
  organ,
  pad,
  ping,
  reese,
  ride,
  rim,
  shaker,
  snare,
  sub,
} from './instruments';
import type { SongDef } from './music';

const chord = (...notes: number[]): number[] => notes.map(midi);

export const SONGS: readonly SongDef[] = [
  {
    name: 'menu',
    bpm: 132,
    bars: 8,
    swing: 0.6,
    space: { drums: 0.12, music: 0.3 },
    write(s) {
      // Fm9 → Dbmaj9 → Bbm9 → C7sus, two bars each.
      const prog = [
        chord(53, 56, 60, 63, 67),
        chord(49, 53, 56, 60, 63),
        chord(46, 49, 53, 56, 60),
        chord(48, 53, 55, 58, 62),
      ];
      const roots = [29, 25, 22, 24];
      s.hit('music', crackle(s.steps(16 * 8)), 0, 0, 0.6);
      for (let bar = 0; bar < 8; bar++) {
        const ci = Math.floor(bar / 2) % 4;
        const notes = prog[ci] ?? [];
        const root = midi(roots[ci] ?? 29);
        s.pattern(
          'drums',
          () => kick({ punch: 0.8, len: 0.38 }),
          bar,
          bar % 2 === 0 ? 'x.........x.....' : 'x......x..x.....',
        );
        s.pattern('drums', clap, bar, '....x.......x...', 0.75);
        s.pattern('drums', () => snare({ len: 0.12, snap: 0.6 }), bar, '....x.......x..3', 0.35);
        s.pattern('drums', () => hat(false), bar, '..x.5.x.5.x.5.x5', 1);
        s.pattern('drums', shaker, bar, '6464646464646464', 0.9);
        if (bar % 4 === 3) s.pattern('drums', () => hat(true), bar, '..............x.', 0.4);
        s.pattern(
          'music',
          () => keys(notes, s.steps(1.5)),
          bar,
          bar % 2 === 0 ? '...x..x...x..x..' : '...x..x....x....',
          0.55,
        );
        s.pattern('bass', () => sub(root, s.steps(3)), bar, 'x.....x...x.....', 0.8);
        s.pattern('bass', () => sub(root * 2, s.steps(1)), bar, '.............x..', 0.45);
        // The chord's fifth an octave up: Ab over Db, G over C7sus (Ab clashed with its G).
        const chop = (notes[2] ?? 0) * 2;
        if (bar % 4 === 3) s.hit('music', bell(chop, s.steps(3)), bar, 13, 0.45);
        if (bar % 4 === 1) s.hit('music', bell(midi(72), s.steps(2)), bar, 14, 0.32);
      }
    },
  },
  {
    name: 'infiltrate',
    bpm: 172,
    bars: 8,
    swing: 0.52,
    space: { drums: 0.15, music: 0.4 },
    write(s) {
      const bassline = [33, 33, 29, 31, 33, 33, 36, 28]; // A1 A1 F1 G1 A1 A1 C2 E1
      for (let bar = 0; bar < 8; bar++) {
        const full = bar >= 4;
        s.pattern('drums', () => kick({ punch: 1, len: 0.32 }), bar, 'x.........x.....');
        s.pattern('drums', () => snare({ tone: 200, len: 0.2 }), bar, '....x.......x...', 0.8);
        s.pattern(
          'drums',
          () => snare({ tone: 200, len: 0.08, snap: 0.5 }),
          bar,
          '.......2.2.....3',
          0.6,
        );
        s.pattern(
          'drums',
          () => hat(false, 1.1),
          bar,
          full ? 'x.5.x.5.x.5.x.55' : 'x.4.x.4.x.4.x.4.',
          0.7,
        );
        if (full) s.pattern('drums', ride, bar, '..x...x...x...x.', 0.3);
        s.pattern('drums', rim, bar, '..............x.', 0.3);
        const note = bassline[bar] ?? 33;
        if (bar % 2 === 0 || note !== bassline[bar - 1]) {
          const held = bar % 2 === 0 && bassline[bar + 1] === note ? 32 : 16;
          s.hit(
            'bass',
            reese(midi(note), s.steps(held - 1), { cutoff: 420, lfo: 0.35, drive: 1.4 }),
            bar,
            0,
            0.75,
          );
        }
        if (bar % 2 === 0) s.hit('music', ping(midi(76)), bar, 0, 0.35);
        if (bar % 2 === 1) s.hit('music', ping(midi(83)), bar, 10, 0.18);
      }
      s.hit('music', pad(chord(57, 60, 64, 71), s.steps(16 * 4 - 2), 900), 0, 0, 0.35);
      s.hit('music', pad(chord(53, 57, 60, 67), s.steps(16 * 4 - 2), 900), 4, 0, 0.35);
    },
  },
  {
    name: 'getaway',
    bpm: 174,
    bars: 8,
    swing: 0.5,
    space: { drums: 0.1, music: 0.25 },
    write(s) {
      const roots = [26, 26, 29, 24, 26, 26, 22, 24]; // D1 D1 F1 C1 D1 D1 Bb0 C1
      const stab = [
        chord(62, 65, 69),
        chord(62, 65, 69),
        chord(65, 69, 72),
        chord(60, 64, 67),
        chord(62, 65, 69),
        chord(62, 65, 69),
        chord(58, 62, 65),
        chord(60, 64, 67),
      ];
      for (let bar = 0; bar < 8; bar++) {
        if (bar === 0 || bar === 4) s.hit('drums', crash(), bar, 0, 0.45);
        s.pattern(
          'drums',
          () => kick({ punch: 1.2, len: 0.3, tone: 52 }),
          bar,
          bar % 2 === 0 ? 'x.........x.....' : 'x.x.......x..x..',
        );
        s.pattern(
          'drums',
          () => snare({ tone: 210, len: 0.18, snap: 1 }),
          bar,
          '....x.......x...',
          0.9,
        );
        s.pattern(
          'drums',
          () => snare({ tone: 210, len: 0.07, snap: 0.6 }),
          bar,
          bar === 7 ? '.......3.3..x5x7' : '.......3.3....3.',
          0.6,
        );
        s.pattern('drums', () => hat(false, 1.2), bar, 'x5x5x5x5x5x5x5x5', 0.6);
        s.pattern('drums', ride, bar, 'x...x...x...x...', 0.25);
        const root = midi(roots[bar] ?? 26);
        s.pattern(
          'bass',
          () => reese(root, s.steps(1.6), { cutoff: 1100, lfo: 2, drive: 2.2 }),
          bar,
          'x.x...x.x.x...x.',
          0.7,
        );
        s.pattern(
          'music',
          () => organ(stab[bar] ?? [], s.steps(0.8)),
          bar,
          '..x...x...x...x.',
          0.35,
        );
        // Siren-ish lead: rising and falling glides, answering every other bar.
        if (bar % 2 === 0) s.hit('music', lead(midi(69), midi(74), s.steps(7), 0.6), bar, 0, 0.45);
        else s.hit('music', lead(midi(74), midi(69), s.steps(7), 0.6), bar, 8, 0.4);
      }
    },
  },
];
