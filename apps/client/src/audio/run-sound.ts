// Sound for one run: plays each tick's SimEvent cues, keeps the drill / alarm / siren loops in
// step with the view (silent while the pause menu is up), and moves the music from infiltrate to
// getaway once the vault opens or the police clock starts. stop() ends the loops; the app picks
// the next screen's music.
import type { Building, RunView, SimEvent } from '@one-job/sim';
import type { AudioEngine } from './audio';
import { SFX_NAMES, createCueMapper, loopsFor, musicPhase, type LoopName } from './cues';

export const LOOP_NAMES: readonly LoopName[] = ['drill-loop', 'alarm-loop', 'siren-loop'];

export type RunSound = {
  /** Once per rendered frame with the events since the last frame. */
  frame(events: readonly SimEvent[], view: RunView): void;
  setPaused(paused: boolean): void;
  stop(): void;
};

export function createRunSound(engine: AudioEngine, b: Building): RunSound {
  let mapper = createCueMapper(b);
  const current = new Map<LoopName, number>();
  let paused = false;
  let phase: 'infiltrate' | 'getaway' = 'infiltrate';
  let lastTick = 0;
  engine.preload(SFX_NAMES.filter((n) => !n.startsWith('ui-')));
  engine.music(phase);

  const setLoops = (want: ReadonlyMap<LoopName, number>): void => {
    for (const name of LOOP_NAMES) {
      const gain = want.get(name) ?? 0;
      if ((current.get(name) ?? 0) === gain) continue;
      current.set(name, gain);
      engine.loop(name, gain);
    }
  };

  return {
    frame(events, view) {
      if (view.tick < lastTick) mapper = createCueMapper(b); // restarted: forget guard modes
      lastTick = view.tick;
      for (const cue of mapper.cues(events, view)) engine.play(cue);
      setLoops(paused ? new Map() : loopsFor(view));
      const next = musicPhase(view);
      if (next !== phase) {
        phase = next;
        engine.music(phase);
      }
    },
    setPaused(on) {
      paused = on;
    },
    stop() {
      setLoops(new Map());
    },
  };
}
