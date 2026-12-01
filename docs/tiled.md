# Tiled conventions for buildings

Buildings are drawn in [Tiled](https://www.mapeditor.org/) (1.10 or later) and saved as JSON maps in `content/tiled/<id>.tmj`. `pnpm build:content` runs `tools/tiled-to-building.ts`, which converts every map into `content/buildings/<id>.json` (the Building format in `docs/spec-sim.md`) and validates it. Never edit the JSON by hand: change the map and rebuild. A test fails if a committed JSON no longer matches its map.

`pnpm build:content --check` writes nothing and fails if any JSON is missing or out of date.

## Map

- Orthogonal, **not infinite**, any tile size (the tileset uses 32 px). Floors may be up to 256×256 tiles; aim for about 40×30.
- The file name is the building id: `building-001.tmj` becomes `"id": "building-001"`.
- Map custom properties:

| Property    | Type   | Required | Meaning                                                                                         |
| ----------- | ------ | -------- | ----------------------------------------------------------------------------------------------- |
| `name`      | string | yes      | Display name, e.g. `Copperline Savings Bank`                                                    |
| `unlockDay` | string | yes      | Day each floor opens, one number per floor, comma-separated. Must be all `0` (the whole building opens Monday): `0,0,0` |
| `version`   | int    | no (1)   | `Building.version`. Bump it whenever a change would alter recorded runs                         |

## Tileset

Every map uses the shared external tileset `content/tiled/tileset.tsj` (image `tileset.png`, drawn by `tools/gen-tileset-image.ts`). Each tile's local id equals its sim tile code, and each tile carries an int property `code` with the same value. The converter reads `code`, falling back to the local id if the property is missing.

| Id / code | Tile        | Swatch                 | Notes                                                      |
| --------- | ----------- | ---------------------- | ---------------------------------------------------------- |
| 0         | floor       | light grey             | Walkable                                                   |
| 1         | wall        | dark grey              | Also what an **empty cell** becomes                        |
| 2         | glass       | light blue, diagonals  | Blocks movement, not sight; the glass cutter opens it       |
| 3         | door        | brown, bar             | Closed at the start; blocks guards and sight until opened  |
| 4         | red door    | red, bar               | Needs the red keycard                                      |
| 5         | blue door   | blue, bar              | Needs the blue keycard                                     |
| 6         | stairs up   | green, stripes         | Leads to the **same (x, y)** on the floor above            |
| 7         | stairs down | dark green, stripes    | Leads to the **same (x, y)** on the floor below            |
| 8         | vault wall  | gold, cross            | The vault's walls; the vault door is one of these tiles     |
| 9         | open door   | grey, dots             | Runtime only (a door once opened): **never paint it**; the converter rejects it |
| 10        | cover       | brown, box             | Furniture: solid, blocks sight. A `decor` object says which piece stands there (a crate if none) |

Flip and rotate flags are ignored.

## Layers

Name layers exactly as below. Group layers are allowed and ignored, so you can keep one group per floor (`Floor 0 (ground)` …) and toggle floors on and off while editing. Any other tile or object layer name is an error, which catches typos.

### Tile layers: `floor-0`, `floor-1`, `floor-2`

One tile layer per floor, numbered from 0 (ground) without gaps. Stairs must pair up: stairs up at (x, y) on floor N need stairs down at (x, y) on floor N + 1.

### Object layers: `<kind>-<floor>`

For example `guards-0`, `loot-2`, `police-1`. The floor number says which floor the objects are on. Each object stands on **the tile under its centre**, so place point objects inside a tile, not on a grid corner. Use point objects (Insert Point) unless the table says otherwise; rectangles and tile objects also work and use their centre.

| Kind       | Object                                | Properties                                                                     |
| ---------- | ------------------------------------- | ------------------------------------------------------------------------------ |
| `entries`  | point, **name** = label on the picker | none                                                                           |
| `guards`   | polyline or polygon (patrol), or point (standing guard) | `id` string (default: object name, else g1, g2…), `facing` int 0–359 (default: direction of the first leg; south for a standing guard) |
| `cameras`  | point, usually on a wall tile          | `angleMin`, `angleMax` int 0–359; `period` int ticks (30 = 1 s)               |
| `keycards` | point                                  | `color` string: `red` or `blue`                                                |
| `loot`     | point                                  | `type` string: `cash`, `bonds` or `gold`; `inVault` bool (default false)       |
| `vault`    | point **on the vault door tile**; exactly one per building | `code` string: three numbers 0–99, e.g. `18-64-31`                  |
| `exits`    | point                                  | `type` string: `van`, `heli` or `boat`                                         |
| `police`   | point (a police spawn)                 | none                                                                           |
| `decor`    | point on the piece's top-left tile     | `kind` string (see below); `rot` int 0, 90, 180 or 270 (default 0)             |

**Decor.** The kinds are the catalog in `packages/shared/src/decor.ts`: each names a model from the generated kit (or a vehicle), a footprint in tiles at `rot` 0 (`parked_van` is 1×2, `helipad` 3×3, everything else 1×1; 90 and 270 swap the sides) and whether it is **solid**. Solid pieces (desks, shelves, counters, lockers, crates, parked vans…) must stand wholly on **cover** tiles and never overlap; walkable pieces (chairs, bins, cones, pallets, roof vents, the helipad…) stand on plain **floor**. `rot` 0 faces south (+y), 90 west, 180 north, 270 east. The game draws a crate on a cover tile with no solid decor.

Angles: 0 = east (+x), 90 = south (down the screen), 180 = west, 270 = north. A camera sweeps clockwise from `angleMin` to `angleMax` and back once per `period`.

**Guard routes.** Each polyline point is a waypoint. The guard walks straight from one to the next and loops from the last back to the first (don't repeat the first point at the end; if you do, it is dropped). Guards walk through nothing: every tile on every leg, including the closing one, must be floor or stairs. Closed doors count as solid, so keep routes horizontal or vertical along open floor.

**Array order.** The sim runs entities in array order, so the converter sorts each kind by floor, then by Tiled object id (the order you created them). Reordering layers or objects in the editor changes nothing. So entry 0 is the earliest-created entry on the lowest floor.

## Validation

`pnpm build:content` rejects a map, and writes no JSON for it, if any of these fail. Every problem is listed at once.

1. **Format**: layer names, required properties and their types, tile codes, one vault object with a three-number code.
2. **Sim structure** (`validateBuilding` in `packages/sim/src/building.ts`): sizes, `unlockDay` per floor, every coordinate on its floor, entries/guard waypoints/keycards/loot/exits/police on walkable tiles, stairs paired, angles 0–359, `period` ≥ 1.
3. **Decor**: known kinds; solid pieces wholly on cover tiles without overlapping; walkable pieces on floor.
4. **Schedule**: every `unlockDay` is 0 (the whole building is open from Monday).
5. **Counts**: exactly **2 entries**, a **vault**, at least **2 exits**. The vault door must be a vault wall tile. The rookie job (`rookie.tmj`) is the one exception: it needs at least 1 entry and 1 exit (see below).
6. **Reachability**, a breadth-first search from **each** entry over all floors (every floor unlocked), stepping north, east, south and west only (the player can't squeeze through a diagonal gap):
   - The player passes floor, stairs and plain doors, red and blue doors once a keycard of that colour has been reached, and the vault door only once the vault is open. Glass is never a route.
   - A tile next to the vault door (N, E, S or W) must be reachable.
   - Every exit must be reachable (with the vault open).
   - Loot with `inVault: false` must be reachable with the vault shut. Loot with `inVault: true` must be reachable only once the vault is open.
7. **Guard routes**: no leg crosses a solid tile (see above).
8. **Doors**: every door, red door and blue door has floor (or stairs) on both sides across its wall, so no furniture stands in front of or behind one.

The tile and object counts of each building's brief (for building 1: 3 floors of 46×36, 8 guards, 7 cameras, 2 keycard doors, 13 loot, furnished, the van parked outside) are checked by that building's test in `tools/test/`, not by the converter. `tools/test/playthrough.test.ts` also plays every weekly building in the real sim (guards and cameras removed): from each entry to each exit it takes both keycards, opens the doors on its way, cracks the vault and escapes, and it walks through every door both ways.

## Generated maps

A map can also be written as a spec in `tools/maps/<id>.ts`: ASCII floors (legend in `tools/maps/legend.ts`: plain tiles, `' '` for void, and one letter per furniture kind, which becomes a cover or floor tile plus a `decor` object facing away from the wall behind it) and lists of entries, guard routes, cameras, loot and so on. `pnpm build:maps` writes the complete Tiled map `content/tiled/<id>.tmj`, which still opens in Tiled; then `pnpm build:content` converts it as usual. A test fails if a generated map is out of date with its spec. Buildings 1–3 are generated: edit `tools/maps/building-00N.ts`, not the .tmj. In dev builds `?building=<id>` plays any bundled building's dry runs before its week (never submitted).

## Building 1: Copperline Savings Bank

Version 2, generated from `tools/maps/building-001.ts`: three floors of 46×36, the whole building open from Monday. Entries: **Front door** (the street) and **Loading yard** (the yard's north corner), both outside. Exits: the **van** parked in the loading yard (floor 0, outside) and the **helicopter** on the roof (floor 2). 8 guards, 7 cameras, 13 loot, a blue and a red keycard door, and furniture everywhere as cover.

- **Floor 0, ground.** A street along the front (parked cars, cones, police arrive here) and a fenced loading yard on the east (crates, the getaway van, a yard guard and a camera on the wall). Inside: the lobby (pillars, sofas, a security desk, a lobby guard and camera; glass windows onto the street), the teller counters with glass windows and a gate, the teller area (desks, cash drawers, a guard), the manager's office (cash, the **blue keycard**), a back corridor under a camera, the **blue-door** security office (bonds), a break room, the west stairwell up and a loading dock with service stairs up into the exec office.
- **Floor 1, offices.** Corridor guard and camera; records (shelves, cabinets, the **red keycard**, a camera), the server room (bonds), the exec office (cash, service stairs down), a glass meeting room and an open-plan office with desk clusters and a guard, leading to the east stairwell up.
- **Floor 2, strongroom and roof.** The guard hall (lockers, a guard post, a patrolling guard) leads through the **red door** to the strongroom wing (deposit boxes with gold, a guard, a camera on the vault approach) and its vault (2 gold, 2 bonds, 2 cash), or out onto the roof (AC units, vents, a guard, a camera) to the helicopter.

## Building 2: Halloway & Finch Auction House

Version 1, generated from `tools/maps/building-002.ts`: two wide floors of 48×34, vault model `vault-002` (deco sunburst door). It plays **wide and glassy**: glass walls let guards and cameras see across the galleries, so cover and timing matter more than doors, and the glass cutter opens shortcuts. Entries: **Front steps** (the street) and **River quay** (the quay on the east). Exits: the **van** in the rear alley and the **boat** at the end of the jetty (a guard walks the jetty). 8 guards, 8 cameras, 15 loot (6 in the vault).

- **Floor 0, ground.** Rear alley (camera, the van), the front street, the quay and jetty on the river (void tiles). Loading dock with service stairs, staff corridor (guard, camera), the **blue-door** security room (the **red keycard**), the curator's office (the **blue keycard**), the archive; glass-walled west and east galleries of display cases (a guard and a camera each), the sale room (rows of chairs, the podium, a guard) and the foyer with the grand stairs.
- **Floor 1, upper.** Service landing, the strongroom behind the **red door** (deposit boxes, a guard, a camera) and its vault (2 gold, 2 cash, 2 bonds), a corridor guard, the director's office, the glass private viewing gallery (guard, camera) and the restoration studio.

## Building 3: Vantage Data Exchange

Version 1, generated from `tools/maps/building-003.ts`: a narrow tower of four floors of 32×28, vault model `vault-003` (tech sliding door). It plays **vertical and tight**: two guards and two stairwells on every floor, so the job is picking which stairs to take past whom. The **blue keycard** is at the bottom and the **red** at the top, so from either entry you cross the whole tower to the vault in the middle. Entries: **Street** (floor 0) and **Rooftop** (floor 3). Exits: the **van** in the west alley and the **helicopter** on the roof. 8 guards, 7 cameras, 13 loot (6 in the vault).

- **Stairs.** West and east cores sit in the same place on every floor; landings alternate between two spots in each core, so every floor has its own way up and down.
- **Floor 0.** Street, west alley (the van) and the garage (parked vans, a guard, a camera), the lobby (reception, turnstiles, a guard and camera) and the security office (the **blue keycard**).
- **Floor 1.** Glass meeting room, corridor guard and camera, the trading floor (desk rows, a guard, a camera) and the manager's glass office.
- **Floor 2.** Battery room, the server hall behind the **blue door** (a maze of rack aisles, a guard sweeping three aisles, a camera) and the vault wing behind the **red door** (a guard, a camera) with the data vault (2 gold, 2 cash, 2 bonds).
- **Floor 3.** The roof (AC units, vents, a guard, a camera, the helipad and the rooftop way in) and the penthouse: the CEO's office (the **red keycard**), private dining and the lounge (a guard).

## Rookie job

`content/tiled/rookie.tmj`, one floor of 21×16: the 60-second tutorial a first-time visitor plays straight away (docs/spec-client.md, Rookie job). Its id `rookie` relaxes the count rule to at least 1 entry and 1 exit; every other rule applies.

- **Back alley** entry in a small start room; one plain **door** into the hall.
- One guard (`g1`) walks the hall north–south on a long beat (rows 1–14), so a player who waits for the guard's back can sneak across row 3 into the far room.
- The vault sits in the far room's lower corner, out of the guard's sight. Its door faces north, its code is `15-5-20`, and it holds one cash bag (`inVault`).
- The van exit is in the far room's top-right corner, off the path to the vault so nobody leaves by accident before the lock.

`tools/test/rookie.test.ts` plays a scripted run (door, sneak, lock, bag, van) and requires a clean escape in under 60 seconds.

