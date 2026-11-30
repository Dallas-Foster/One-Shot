// Decor catalog: the furnishings a building's `decor` list may name (docs/tiled.md, Decor).
// Each kind is a model from the generated kit or vehicles .glb, a footprint in tiles (w × h at
// rot 0, swapped at 90 / 270) and whether it is solid. Solid decor stands on Cover tiles (it
// blocks movement and sight in the sim); walkable decor (chairs, bins, cones) stands on floor and
// never changes the rules. The content validator and the renderer both read this table.
// No zod here, so the client can import it cheaply (@one-job/shared/decor).

export type DecorDef = {
  model: string;
  source: 'kit' | 'vehicles';
  solid: boolean;
  /** Footprint in tiles at rot 0: w along x, h along y. */
  size: readonly [number, number];
};

const solid = (model: string, size: readonly [number, number] = [1, 1]): DecorDef => ({
  model,
  source: 'kit',
  solid: true,
  size,
});
const walkable = (model: string, size: readonly [number, number] = [1, 1]): DecorDef => ({
  model,
  source: 'kit',
  solid: false,
  size,
});

export const DECOR = {
  // Office and bank furniture (solid cover).
  desk: solid('desk'),
  desk_computer: solid('desk_computer'),
  filing_cabinet: solid('filing_cabinet'),
  bookshelf: solid('bookshelf'),
  sofa: solid('sofa'),
  coffee_table: solid('coffee_table'),
  counter: solid('counter'),
  teller_window: solid('teller_window'),
  water_cooler: solid('water_cooler'),
  plant_pot: solid('plant_pot'),
  locker: solid('locker'),
  server_rack: solid('server_rack'),
  vending_machine: solid('vending_machine'),
  deposit_boxes: solid('deposit_boxes'),
  cash_trolley: solid('cash_trolley'),
  // Yard, dock and roof (solid cover).
  crate_large: solid('crate_large'),
  crate_stack: solid('crate_stack'),
  barrel: solid('barrel'),
  fence: solid('fence_section'),
  roof_ac_unit: solid('roof_ac_unit'),
  parked_van: { model: 'van', source: 'vehicles', solid: true, size: [1, 2] },
  // Small things you walk past or through.
  office_chair: walkable('office_chair'),
  chair: walkable('chair'),
  bin: walkable('bin'),
  lamp_floor: walkable('lamp_floor'),
  crate_small: walkable('crate_small'),
  pallet: walkable('pallet'),
  traffic_cone: walkable('traffic_cone'),
  dock_bollard: walkable('dock_bollard'),
  roof_vent: walkable('roof_vent'),
  helipad: walkable('helipad', [3, 3]),
} as const satisfies Record<string, DecorDef>;

export type DecorKind = keyof typeof DECOR;

/** What a Cover tile with no solid decor on it shows. */
export const DEFAULT_COVER: DecorKind = 'crate_large';

export function isDecorKind(kind: string): kind is DecorKind {
  return Object.hasOwn(DECOR, kind);
}

/** Footprint w × h for a rotation (90 and 270 swap the sides). */
export function footprintSize(def: DecorDef, rot: number): [number, number] {
  const [w, h] = def.size;
  return rot === 90 || rot === 270 ? [h, w] : [w, h];
}

/** Tiles a decor item covers: its anchor (x, y) is the footprint's top-left (lowest x and y). */
export function footprint(
  def: DecorDef,
  d: { x: number; y: number; rot: number },
): { x: number; y: number }[] {
  const [w, h] = footprintSize(def, d.rot);
  const out: { x: number; y: number }[] = [];
  for (let dy = 0; dy < h; dy++)
    for (let dx = 0; dx < w; dx++) out.push({ x: d.x + dx, y: d.y + dy });
  return out;
}
