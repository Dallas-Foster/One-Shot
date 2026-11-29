// step: advance a run by one tick (docs/spec-sim.md, tick order in step.ts).
// Order: apply input → movement → interactions and gadgets → vault → noise → cameras → guards →
// police → heat → catch/escape check → emit events → tick + 1.
// Systems arrive ticket by ticket; the ones not built yet are marked where they slot in.
import { MAX_TICKS } from './constants';
import { updateGuards } from './guards';
import { unpackInput } from './inputs';
import { movePlayer } from './movement';
import { RunStatus, type RunState, type SimEvent } from './types';

/**
 * Advance s by one tick using one packed input. Mutates s and returns the tick's events.
 * Once the run has ended (escaped or caught) it does nothing and returns no events.
 */
export function step(s: RunState, input: number): SimEvent[] {
  if (s.status !== RunStatus.Running) return [];
  const events: SimEvent[] = [];

  // Apply input. Unknown dir or gadget codes count as none.
  const inp = unpackInput(input);

  // Movement.
  movePlayer(s, s.player, { dir: inp.dir, sneak: inp.sneak, run: inp.run });

  // Interactions and gadgets (T07, T08).
  // Vault (T09).
  // Noise (T06).
  // Cameras (T06).
  // Guards: PATROL and SUSPICIOUS (T05); INVESTIGATE, ALERT and SEARCH (T06).
  updateGuards(s, inp.sneak, events);

  // Police (T09).
  // Heat (T06).

  // Catch/escape check. Guards, police and exits arrive in T06 and T09; the tick cap is here.
  checkTickCap(s, events);

  // Emit events: everything above pushed into `events` in order.
  s.tick += 1;
  return events;
}

/** Ending the tick that would be tick MAX_TICKS counts as caught: at most MAX_TICKS steps run. */
function checkTickCap(s: RunState, events: SimEvent[]): void {
  if (s.status !== RunStatus.Running || s.tick + 1 < MAX_TICKS) return;
  s.status = RunStatus.Caught;
  s.splits.end = s.tick + 1;
  s.splits.lossReason = 'caught';
  events.push({ type: 'caught', by: 'time' });
}
