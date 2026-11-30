// getView: the render snapshot the client draws (docs/spec-sim.md, Public API).
// The view shares no objects with the state, so the client can keep old views for interpolation.
// Actor positions (player, guards, cameras, police) are in units; tile effects and tileChanges
// are in whole tiles.
import {
  CAMERA_HALF_ANGLE_DEG,
  CAMERA_RANGE_UNITS,
  GUARD_VISION_HALF_ANGLE_DEG,
  GUARD_VISION_RANGE_UNITS,
  INTERACT_DOOR_TICKS,
  INTERACT_GLASS_TICKS,
  INTERACT_KEYCARD_TICKS,
  INTERACT_LOOT_TICKS,
} from './constants';
import { tileCentre } from './run';
import { InteractKind, type InteractKindCode, type RunState, type RunView } from './types';
import { lockArc, lockHalfArc, lockTurning, ringSpeed } from './vault';

/**
 * Ticks a hold-to-interact takes to finish. 0 for none and for the vault presses (Lock, Drill):
 * each press acts at once, and the drill then runs on its own (progress in vault.drillTicks).
 */
export function interactTotal(kind: InteractKindCode): number {
  switch (kind) {
    case InteractKind.Door:
      return INTERACT_DOOR_TICKS;
    case InteractKind.Keycard:
      return INTERACT_KEYCARD_TICKS;
    case InteractKind.Loot:
      return INTERACT_LOOT_TICKS;
    case InteractKind.Glass:
      return INTERACT_GLASS_TICKS;
    default:
      return 0;
  }
}

/** Tiles that differ from the building JSON (doors opened, glass cut), floor by floor, row-major. */
export function tileChanges(s: RunState): RunView['tileChanges'] {
  const out: RunView['tileChanges'] = [];
  s.building.floors.forEach((f, floor) => {
    const now = s.tiles[floor];
    if (now === undefined) return;
    for (let i = 0; i < f.tiles.length; i++) {
      const tile = now[i];
      if (tile === undefined || tile === f.tiles[i]) continue;
      out.push({ floor, x: i % f.width, y: Math.trunc(i / f.width), tile });
    }
  });
  return out;
}

export function getView(s: RunState): RunView {
  const p = s.player;
  const b = s.building;
  return {
    tick: s.tick,
    status: s.status,
    player: {
      floor: p.floor,
      x: p.x,
      y: p.y,
      facing: p.facing,
      gait: p.gait,
      carryHalfUnits: p.carryHalfUnits,
      carriedValue: p.carriedValue,
      keycards: { red: p.keycards.red, blue: p.keycards.blue },
      charges: p.charges.slice(),
      interact: {
        kind: p.interact.kind,
        progress: p.interact.ticks,
        total: interactTotal(p.interact.kind),
      },
    },
    guards: s.guards.map((g) => ({
      floor: g.floor,
      x: g.x,
      y: g.y,
      facing: g.facing,
      mode: g.mode,
      suspicion: g.suspicion,
      cone: { range: GUARD_VISION_RANGE_UNITS, halfAngle: GUARD_VISION_HALF_ANGLE_DEG },
    })),
    cameras: s.cameras.map((c, i) => {
      const def = b.cameras[i];
      return {
        floor: def?.floor ?? 0,
        x: tileCentre(def?.x ?? 0),
        y: tileCentre(def?.y ?? 0),
        angle: c.angle,
        disabled: c.disabledTicks > 0,
        cone: { range: CAMERA_RANGE_UNITS, halfAngle: CAMERA_HALF_ANGLE_DEG },
      };
    }),
    tileChanges: tileChanges(s),
    keycardTaken: s.keycardTaken.slice(),
    lootTaken: s.lootTaken.slice(),
    smoke: s.smoke.map((e) => ({ ...e })),
    decoys: s.decoys.map((e) => ({ ...e })),
    vault: {
      open: s.vault.open,
      stage: s.vault.stage,
      ring: s.vault.ring,
      spin: lockTurning(s) ? ringSpeed(s.vault.stage) : 0,
      arc: lockArc(s.building.vault.code, s.vault.stage),
      halfArc: lockHalfArc(s.vault.stage),
      lockoutTicks: s.vault.lockoutTicks,
      drillTicks: s.vault.drillTicks,
    },
    heat: s.heat,
    clean: s.clean,
    policeClock: s.police.clock < 0 ? null : s.police.clock,
    police: s.police.units.map((u) => ({ floor: u.floor, x: u.x, y: u.y, facing: u.facing })),
  };
}
