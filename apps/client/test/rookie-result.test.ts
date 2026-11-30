// T13: the rookie job's coaching steps and the run result the results screen shows.
import { describe, expect, it } from 'vitest';
import {
  GuardMode,
  RunStatus,
  SUB,
  Tile,
  createRun,
  getView,
  tileCentre,
  type RunView,
} from '@one-job/sim';
import { createDryRun } from '../src/game/dry-run';
import { phaseTicks, resultOf } from '../src/game/result';
import { codeText, guideHint, reachedStep } from '../src/game/rookie-guide';
import { rookieBuilding } from './helpers';

const b = rookieBuilding();
const start = (): RunView =>
  getView(createRun(b, { seed: 1, entry: 0, unlockedFloors: 1, mode: 'rookie' }));
const door = (() => {
  const f = b.floors[0];
  const i = f?.tiles.indexOf(Tile.Door) ?? -1;
  const w = f?.width ?? 1;
  return { x: i % w, y: Math.trunc(i / w) };
})();
const at = (v: RunView, tx: number, ty: number): RunView => ({
  ...v,
  player: { ...v.player, x: tileCentre(tx), y: tileCentre(ty) },
});

describe('rookie guide', () => {
  it('walks through move → door → sneak → dial → bag → exit as the view progresses', () => {
    const v0 = start();
    expect(reachedStep(v0, b, 0)).toBe(0);
    const moved = at(v0, (b.entries[0]?.x ?? 0) + 1, b.entries[0]?.y ?? 0);
    expect(reachedStep(moved, b, 0)).toBe(1);
    const opened: RunView = {
      ...moved,
      tileChanges: [{ floor: 0, x: door.x, y: door.y, tile: Tile.OpenDoor }],
    };
    expect(reachedStep(opened, b, 0)).toBe(2);
    const atVault = at(opened, b.vault.doorX, b.vault.doorY - 1);
    expect(reachedStep(atVault, b, 0)).toBe(3);
    const open: RunView = { ...atVault, vault: { ...atVault.vault, open: true } };
    expect(reachedStep(open, b, 0)).toBe(4);
    expect(reachedStep({ ...open, lootTaken: [true] }, b, 0)).toBe(5);
  });

  it('never steps back, and names the step and progress', () => {
    const h = guideHint(3, start(), b, 0);
    expect(h).toMatchObject({ step: 'dial', index: 3, total: 6, warn: null });
    expect(h.text).toContain(codeText(b));
    expect(codeText(b)).toBe('15 · 5 · 20');
    expect(guideHint(0, start(), b, 0).step).toBe('move');
  });

  it('warns when the guard notices the player', () => {
    const v = start();
    const seen: RunView = {
      ...v,
      guards: v.guards.map((g) => ({ ...g, mode: GuardMode.Suspicious })),
    };
    expect(guideHint(2, seen, b, 0).warn).toContain('Spotted');
  });
});

describe('run result', () => {
  it('splits a run into infiltrate, crack, loot and getaway', () => {
    expect(
      phaseTicks({
        vaultReached: 300,
        vaultOpen: 420,
        lastLoot: 500,
        end: 900,
        leftInVault: 0,
        lossReason: null,
      }),
    ).toEqual({ infiltrate: 300, crack: 120, loot: 80, getaway: 400 });
    // Never reached the vault: only the end is known.
    expect(
      phaseTicks({
        vaultReached: null,
        vaultOpen: null,
        lastLoot: 200,
        end: 600,
        leftInVault: 0,
        lossReason: 'caught',
      }),
    ).toEqual({ infiltrate: null, crack: null, loot: null, getaway: null });
    // Loot picked up before the vault opened does not count as the loot phase.
    expect(
      phaseTicks({
        vaultReached: 100,
        vaultOpen: 200,
        lastLoot: 50,
        end: 400,
        leftInVault: 0,
        lossReason: null,
      }),
    ).toEqual({ infiltrate: 100, crack: 100, loot: 0, getaway: 200 });
  });

  it('is null while running, then reads score and status from the sim state', () => {
    const r = createDryRun(b, { seed: 1, entry: 0, unlockedFloors: 1, mode: 'rookie' });
    expect(r.opts.mode).toBe('rookie');
    expect(resultOf(r)).toBeNull();
    r.state.status = RunStatus.Caught;
    r.state.player.carriedValue = 400;
    r.state.player.carried = [0];
    r.state.tick = 5 * SUB;
    expect(resultOf(r)).toMatchObject({
      mode: 'rookie',
      buildingId: 'rookie',
      escaped: false,
      score: 100, // caught keeps 25%
      carried: 400,
      bags: 1,
      ticks: 5000,
      vaultOpened: false,
    });
  });
});
