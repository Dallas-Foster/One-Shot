import { describe, expect, it } from 'vitest';
import { exitUnderPlayer } from '../src/interact';
import { step } from '../src/step';
import { Dir, GuardMode, RunStatus } from '../src/types';
import { guardAt, inputOf, run } from './helpers';
import { interactRun, ROOM } from './interact-helpers';

const exits = [{ type: 'van' as const, floor: 0, x: 5, y: 2 }];

describe('escape', () => {
  it('the player centre entering an exit tile ends the run as escaped', () => {
    const s = interactRun(ROOM, [3, 2], { exits });
    // From x = 3500, walking 100 per tick: x reaches 5000 (tile 5) on the 15th tick.
    run(s, inputOf({ dir: Dir.E }), 14);
    expect(s.status).toBe(RunStatus.Running);
    expect(exitUnderPlayer(s)).toBe(-1);
    const events = step(s, inputOf({ dir: Dir.E }));
    expect(events).toContainEqual({ type: 'escaped', exit: 0 });
    expect(s.status).toBe(RunStatus.Escaped);
    expect(s.splits.end).toBe(15);
    expect(s.splits.lossReason).toBeNull();
    expect(step(s, inputOf({ dir: Dir.E }))).toEqual([]);
    expect(s.tick).toBe(15);
  });

  it('reports the first matching exit in array order', () => {
    const s = interactRun(ROOM, [5, 2], {
      exits: [
        { type: 'heli', floor: 0, x: 1, y: 1 },
        ...exits,
        { type: 'boat', floor: 0, x: 5, y: 2 },
      ],
    });
    expect(exitUnderPlayer(s)).toBe(1);
    s.player.floor = 1; // a different floor never matches
    expect(exitUnderPlayer(s)).toBe(-1);
  });

  it('a catch on the same tick as reaching an exit wins', () => {
    const s = interactRun(ROOM, [5, 2], {
      exits,
      guards: [{ id: 'g', floor: 0, patrol: [[5, 2]], facing: 0 }],
    });
    guardAt(s).mode = GuardMode.Alert;
    const events = step(s, inputOf());
    expect(events).toContainEqual({ type: 'caught', by: 'guard' });
    expect(events.some((e) => e.type === 'escaped')).toBe(false);
    expect(s.status).toBe(RunStatus.Caught);
  });
});
