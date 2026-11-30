// step: advance a run by one tick (docs/spec-sim.md, tick order in step.ts).
// Order: apply input → movement → interactions and gadgets → vault → noise → cameras → guards →
// police → heat → catch/escape check → emit events → tick + 1.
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
import { policeCatches, updatePolice } from './police';
import { endCaught } from './scoring';
import { RunStatus, type RunState, type SimEvent } from './types';
import { updateVault } from './vault';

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

  // Interactions, gadgets and the vault. Doors, glass and a missed lock ring push one-off noises
  // for the noise phase.
  const noises: Noise[] = [];
  updateInteract(s, inp.interact, floorDelta !== 0, noises, events);
  updateGadgets(s, inp.gadget, inp.targetX, inp.targetY, events);
  updateVault(s, inp.run, noises, events);

  updateNoise(s, noises, events);
  updateCameras(s, events);
  updateGuards(s, inp.sneak, events);
  updatePolice(s, events);
  updateHeat(s, events);

  // Catch/escape check. A catch on the same tick as reaching an exit wins; guards before police.
  if (guardCatches(s)) endCaught(s, 'guard', events);
  if (policeCatches(s)) endCaught(s, 'police', events);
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
