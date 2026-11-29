// step: advance a run by one tick (docs/spec-sim.md, tick order in step.ts).
// Order: apply input → movement → interactions and gadgets → vault → noise → cameras → guards →
// police → heat → catch/escape check → emit events → tick + 1.
// Systems arrive ticket by ticket; the ones not built yet are marked where they slot in.
import { updateCameras } from './cameras';
import { MAX_TICKS } from './constants';
import { updateGadgets } from './gadgets';
import { guardCatches } from './guard-states';
import { updateGuards } from './guards';
import { updateHeat } from './heat';
import { unpackInput } from './inputs';
import { checkEscape, updateInteract } from './interact';
import { movePlayer } from './movement';
import { updateNoise, type Noise } from './noise';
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
  const floorDelta = movePlayer(s, s.player, { dir: inp.dir, sneak: inp.sneak, run: inp.run });

  // Interactions and gadgets. Doors and glass push one-off noises for the noise phase.
  const noises: Noise[] = [];
  updateInteract(s, inp.interact, floorDelta !== 0, noises, events);
  updateGadgets(s, inp.gadget, inp.targetX, inp.targetY, events);
  // Vault (T09).

  updateNoise(s, noises, events);
  updateCameras(s, events);
  updateGuards(s, inp.sneak, events);

  // Police (T09).

  updateHeat(s, events);

  // Catch/escape check. A catch on the same tick as reaching an exit wins. Police catches in T09.
  if (guardCatches(s)) endCaught(s, 'guard', events);
  checkEscape(s, events);
  checkTickCap(s, events);

  // Emit events: everything above pushed into `events` in order.
  s.tick += 1;
  return events;
}

/** Ending the tick that would be tick MAX_TICKS counts as caught: at most MAX_TICKS steps run. */
function checkTickCap(s: RunState, events: SimEvent[]): void {
  if (s.tick + 1 < MAX_TICKS) return;
  endCaught(s, 'time', events);
}

/** End the run as caught at the end of this tick. Does nothing if it has already ended. */
function endCaught(s: RunState, by: 'guard' | 'police' | 'time', events: SimEvent[]): void {
  if (s.status !== RunStatus.Running) return;
  s.status = RunStatus.Caught;
  s.splits.end = s.tick + 1;
  s.splits.lossReason = 'caught';
  events.push({ type: 'caught', by });
}
