// Rookie job coaching (docs/spec-client.md, Rookie job): one hint at a time teaching move, door,
// sneak past the guard, the dial, the bag and the exit. The step is read from the RunView only, so
// the guide never affects the run; it only moves forward.
import { GuardMode, Tile, toTile, type Building, type RunView } from '@one-job/sim';
import { nearVault } from '../ui/hud-model';

export type GuideStep = 'move' | 'door' | 'sneak' | 'dial' | 'bag' | 'exit';
export const GUIDE_STEPS: readonly GuideStep[] = ['move', 'door', 'sneak', 'dial', 'bag', 'exit'];

export type GuideHint = {
  step: GuideStep;
  index: number;
  total: number;
  text: string;
  warn: string | null;
};

/** The vault code as the rookie hint shows it: [15, 5, 20] → "15 · 5 · 20". */
export function codeText(b: Building): string {
  return b.vault.code.join(' · ');
}

function hintText(step: GuideStep, b: Building): string {
  switch (step) {
    case 'move':
      return 'WASD or arrow keys to move. Head for the door.';
    case 'door':
      return 'Hold E at the door to open it.';
    case 'sneak':
      return "A guard walks the hall. Press C to sneak: slow and silent. Wait for the guard's back, then cross to the far room.";
    case 'dial':
      return `Vault code ${codeText(b)}. At the vault door, tap E or Space as the dial shows each number.`;
    case 'bag':
      return 'Vault open: the police clock is running. Hold E to bag the cash.';
    case 'exit':
      return 'Bags slow you down. Get to the van!';
  }
}

/** True once any closed door of the building has been opened. */
function doorOpened(v: RunView, b: Building): boolean {
  return v.tileChanges.some((c) => {
    const f = b.floors[c.floor];
    return c.tile === Tile.OpenDoor && f?.tiles[c.y * f.width + c.x] === Tile.Door;
  });
}

/** How far the view has got through the lesson, ignoring earlier progress. */
export function reachedStep(v: RunView, b: Building, entry: number): number {
  if (v.lootTaken.some(Boolean)) return 5;
  if (v.vault.open) return 4;
  if (nearVault(v, b)) return 3;
  if (doorOpened(v, b)) return 2;
  const e = b.entries[entry];
  const moved =
    e === undefined ||
    toTile(v.player.x) !== e.x ||
    toTile(v.player.y) !== e.y ||
    v.player.floor !== e.floor;
  return moved ? 1 : 0;
}

/** Next hint: never goes back a step (walking away from the vault keeps the dial hint). */
export function guideHint(prev: number, v: RunView, b: Building, entry: number): GuideHint {
  const index = Math.min(GUIDE_STEPS.length - 1, Math.max(prev, reachedStep(v, b, entry)));
  const step = GUIDE_STEPS[index] ?? 'exit';
  const seen = v.guards.some((g) => g.floor === v.player.floor && g.mode !== GuardMode.Patrol);
  return {
    step,
    index,
    total: GUIDE_STEPS.length,
    text: hintText(step, b),
    warn: seen ? 'Spotted! Get out of the cone and sneak (C).' : null,
  };
}
