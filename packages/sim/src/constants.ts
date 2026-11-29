// Starting constants from docs/spec-sim.md ("Systems and constants").
// Tune values in playtests, but never to make a test pass (CLAUDE.md hard rule 2).
// Units: positions and distances in sub-tile units (1 tile = SUB), time in ticks,
// money in thousands of dollars, angles in whole degrees, percentages as integers.

// ── Time and space ───────────────────────────────────────────────────────────
export const SUB = 1000; // sub-tile units per tile
export const TICK_HZ = 30;
export const MAX_TICKS = 18_000; // 10 minutes; hitting it counts as caught

// ── Movement ─────────────────────────────────────────────────────────────────
export const WALK_SPEED_UNITS = 100; // per tick (3 tiles/s)
export const SNEAK_SPEED_UNITS = 50;
export const RUN_SPEED_UNITS = 167;
export const DIAGONAL_NUM = 707; // diagonal speed × DIAGONAL_NUM / DIAGONAL_DEN
export const DIAGONAL_DEN = 1000;
export const PLAYER_RADIUS_UNITS = 300;

// ── Carry weight ─────────────────────────────────────────────────────────────
// speed × (100 − CARRY_SLOW_PCT_PER_HALF_UNIT × halfUnits) / 100, floored at CARRY_MIN_SPEED_PCT.
export const CARRY_SLOW_PCT_PER_HALF_UNIT = 4;
export const CARRY_MIN_SPEED_PCT = 40;
export const MAX_CARRY_HALF_UNITS = 12;
export const LOOT_HALF_UNITS = { cash: 2, bonds: 1, gold: 4 } as const;

// ── Noise (radius in units, emitted every N ticks while active) ──────────────
export const NOISE_RUN_RADIUS_UNITS = 4000;
export const NOISE_RUN_INTERVAL_TICKS = 10;
export const NOISE_WALK_RADIUS_UNITS = 1500;
export const NOISE_WALK_INTERVAL_TICKS = 20;
// Sneaking is silent.
export const NOISE_DOOR_RADIUS_UNITS = 1000;
export const NOISE_GLASS_CUT_RADIUS_UNITS = 3000;
export const NOISE_DRILL_RADIUS_UNITS = 10_000;
export const NOISE_DRILL_INTERVAL_TICKS = 15;
export const NOISE_DECOY_RADIUS_UNITS = 6000;
export const NOISE_DECOY_INTERVAL_TICKS = 30;

// ── Guard vision ─────────────────────────────────────────────────────────────
export const GUARD_VISION_RANGE_UNITS = 6000;
export const GUARD_VISION_HALF_ANGLE_DEG = 45;

// ── Guard states ─────────────────────────────────────────────────────────────
export const SUSPICION_MAX = 100; // reaching it = ALERT
// While seen: + max(SUSPICION_RISE_MIN, SUSPICION_RISE_BASE − distance in tiles) per tick,
// divided by SUSPICION_SNEAK_DIVISOR while sneaking.
export const SUSPICION_RISE_BASE = 10;
export const SUSPICION_RISE_MIN = 2;
export const SUSPICION_SNEAK_DIVISOR = 2;
export const SUSPICION_DECAY_PER_TICK = 1; // while unseen
export const INVESTIGATE_LOOK_TICKS = 90;
export const ALERT_LOSE_SIGHT_TICKS = 60; // unseen this long while ALERT = SEARCH
export const SEARCH_TICKS = 150;
// Look-around turn rate (investigate and search); 4° × 90 ticks = one full turn. Added in T06.
export const GUARD_LOOK_TURN_DEG_PER_TICK = 4;
export const GUARD_PATROL_SPEED_UNITS = 60;
export const GUARD_CHASE_SPEED_UNITS = 140;
export const GUARD_CATCH_RADIUS_UNITS = 600;

// ── Cameras ──────────────────────────────────────────────────────────────────
export const CAMERA_RANGE_UNITS = 7000;
export const CAMERA_HALF_ANGLE_DEG = 30;
export const CAMERA_SPOT_TICKS = 15; // consecutive ticks visible = camera alarm
export const CAMERA_ALARM_GUARDS = 2; // nearest guards sent to INVESTIGATE

// ── Heat ─────────────────────────────────────────────────────────────────────
export const HEAT_MAX = 100;
export const HEAT_CAMERA_ALARM = 25;
export const HEAT_GUARD_ALERT = 20; // once per guard
export const HEAT_ALERT_ONGOING = 2; // per HEAT_ALERT_INTERVAL_TICKS while any guard is ALERT
export const HEAT_ALERT_INTERVAL_TICKS = 30;
export const HEAT_DRILL = 30;
export const HEAT_POLICE_EARLY = 75; // at or above this before the vault opens: police clock starts

// ── Interact ─────────────────────────────────────────────────────────────────
export const INTERACT_REACH_UNITS = 1000;
export const INTERACT_DOOR_TICKS = 10;
export const INTERACT_KEYCARD_TICKS = 10;
export const INTERACT_LOOT_TICKS = 15;
export const INTERACT_GLASS_TICKS = 60; // needs a glass cutter charge

// ── Gadgets ──────────────────────────────────────────────────────────────────
export const DECOY_NOISE_TICKS = 150;
export const DECOY_THROW_RANGE_UNITS = 6000;
export const EMP_RADIUS_UNITS = 4000;
export const EMP_DISABLE_TICKS = 300;
export const EMP_THROW_RANGE_UNITS = 5000;
export const SMOKE_SIZE_TILES = 3; // 3×3 tiles centred on the target
export const SMOKE_TICKS = 240;
export const SMOKE_THROW_RANGE_UNITS = 5000;
export const GADGET_CHARGES = { decoy: 2, emp: 1, smoke: 2, cutter: 2 } as const;

// ── Vault ────────────────────────────────────────────────────────────────────
export const DIAL_NUMBERS = 100; // dial shows 0–99
export const DIAL_TICKS_PER_NUMBER = 2;
export const DIAL_TOLERANCE = 2; // interact within ±2 of the target
export const DIAL_LOCKOUT_TICKS = 30;
export const DRILL_TICKS = 450;

// ── Police ───────────────────────────────────────────────────────────────────
// Clock length = POLICE_CLOCK_BASE_TICKS − POLICE_CLOCK_PER_HEAT_TICKS × Heat.
export const POLICE_CLOCK_BASE_TICKS = 2700;
export const POLICE_CLOCK_PER_HEAT_TICKS = 9;
// Units spawned = POLICE_UNITS_BASE + Heat ÷ POLICE_HEAT_PER_UNIT.
export const POLICE_UNITS_BASE = 1;
export const POLICE_HEAT_PER_UNIT = 25;
export const POLICE_SPEED_UNITS = 130;
export const POLICE_CATCH_RADIUS_UNITS = 600;

// ── Days ─────────────────────────────────────────────────────────────────────
export const EXITS_UNLOCK_DAY = 3; // 0 = Mon … 3 = Thu: getaway routes open for dry runs

// ── Score (money in thousands of dollars) ────────────────────────────────────
export const LOOT_VALUE = { cash: 250, bonds: 400, gold: 600 } as const;
export const CLEAN_ESCAPE_PCT = 120; // escaped and clean
export const CAUGHT_KEEP_PCT = 25; // caught or tick cap
