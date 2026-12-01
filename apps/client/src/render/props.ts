// Things in the building that show sim state: loot (gone once taken), keycards, security cameras
// (sweeping, blue while EMP'd), the vault set piece (door opens when the sim opens the vault) and
// the getaway vehicles at the exits. Kit models when loaded, coloured placeholder boxes otherwise.
import * as THREE from 'three';
import { Tile, type Building, type ExitType, type LootType, type RunView } from '@one-job/sim';
import { lerpAngleDeg } from '../game/interp';
import type { GameAssets } from './assets';
import { CAMERA_COLOR, CAMERA_DISABLED_COLOR } from './cubes';
import { KNEE_H, SLAB_H, WALL_H, floorY, isCutaway } from './level';
import { ownMaterials } from './materials';

export const LOOT_COLORS: Readonly<Record<LootType, number>> = {
  cash: 0x5fbf5f,
  bonds: 0xe6dcb0,
  gold: 0xffc83a,
};
export const CAMERA_MOUNT_H = 1.15;
/** Keycards float big and high over a pulsing floor ring in their colour, so they are easy to spot. */
export const KEYCARD_SCALE = 4; // the card model is real size (0.14 tiles); stood upright
export const KEYCARD_LIFT = 0.55;
export const KEYCARD_COLORS: Readonly<Record<'red' | 'blue', number>> = {
  red: 0xff4636,
  blue: 0x3d7bff,
};
const keycardRing = new THREE.RingGeometry(0.26, 0.42, 24).rotateX(-Math.PI / 2);
export const VAULT_OPEN_SECONDS = 1.2;
const DIRS: readonly [number, number, number][] = [
  [1, 0, 0],
  [0, 1, 90],
  [-1, 0, 180],
  [0, -1, 270],
];

/** Model yaw (three.js rotation.y) that points a +z-facing model along sim angle deg. */
export function yawFor(deg: number): number {
  return THREE.MathUtils.degToRad(90 - deg);
}

/** Sim angle of the vault door's outside: across the vault wall, away from the vault's loot. */
export function vaultOutside(b: Building): number {
  const v = b.vault;
  const f = b.floors[v.floor];
  const at = (x: number, y: number): number => f?.tiles[y * (f?.width ?? 0) + x] ?? Tile.Wall;
  const alongX =
    at(v.doorX - 1, v.doorY) === Tile.VaultWall || at(v.doorX + 1, v.doorY) === Tile.VaultWall;
  const inside = b.loot.filter((l) => l.inVault && l.floor === v.floor);
  const mean = (k: 'x' | 'y', fallback: number): number =>
    inside.length === 0 ? fallback : inside.reduce((s, l) => s + l[k], 0) / inside.length;
  if (alongX) return mean('y', v.doorY - 1) < v.doorY ? 90 : 270;
  return mean('x', v.doorX - 1) < v.doorX ? 0 : 180;
}

/** How far off the wall face a camera hangs, past the tile edge (0.5). */
export const CAMERA_STANDOFF = 0.62;
/** Cameras are drawn larger than life so they read from the game's camera distance. */
export const CAMERA_SCALE = 1.7;

/**
 * Where a camera hangs relative to its tile centre, in tiles. A camera on a solid tile (a wall) is
 * never left inside it: it goes on the face looking into the room, preferring an open neighbour
 * (N, E, S, W), then one with furniture, then any; among equals, the one nearest the middle of
 * its sweep. A camera on an open tile stays centred.
 */
export function cameraMount(
  b: Building,
  c: { floor: number; x: number; y: number; angleMin: number; angleMax: number },
): { dx: number; dy: number } {
  const f = b.floors[c.floor];
  if (f === undefined) return { dx: 0, dy: 0 };
  const at = (x: number, y: number): number =>
    x < 0 || y < 0 || x >= f.width || y >= f.height
      ? Tile.Wall
      : (f.tiles[y * f.width + x] ?? Tile.Wall);
  const rank = (t: number): number =>
    t === Tile.Wall || t === Tile.VaultWall ? 2 : t === Tile.Cover || t === Tile.Glass ? 1 : 0;
  if (rank(at(c.x, c.y)) === 0) return { dx: 0, dy: 0 };
  const mid = (c.angleMin + ((c.angleMax - c.angleMin + 360) % 360) / 2) % 360;
  const off = (a: number): number => {
    const d = Math.abs(a - mid) % 360;
    return Math.min(d, 360 - d);
  };
  const score = (d: readonly [number, number, number]): number =>
    rank(at(c.x + d[0], c.y + d[1])) * 1000 + off(d[2]);
  const best = DIRS.reduce((a, d) => (score(d) < score(a) ? d : a));
  return { dx: best[0] * CAMERA_STANDOFF, dy: best[1] * CAMERA_STANDOFF };
}

/** Sim angle with the longest run of open floor from an exit tile (where its vehicle points). */
export function exitHeading(b: Building, e: { floor: number; x: number; y: number }): number {
  const f = b.floors[e.floor];
  if (f === undefined) return 0;
  let best = 0;
  let bestRun = -1;
  for (const [dx, dy, deg] of DIRS) {
    let run = 0;
    for (let k = 1; k <= 6; k++) {
      const x = e.x + dx * k;
      const y = e.y + dy * k;
      if (
        x < 0 ||
        y < 0 ||
        x >= f.width ||
        y >= f.height ||
        f.tiles[y * f.width + x] !== Tile.Floor
      )
        break;
      run++;
    }
    if (run > bestRun) {
      bestRun = run;
      best = deg;
    }
  }
  return best;
}

const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

function placeholder(color: number, size: [number, number, number], basic = false): THREE.Mesh {
  const material = basic
    ? new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false })
    : new THREE.MeshLambertMaterial({ color });
  const mesh = new THREE.Mesh(box, material);
  mesh.scale.set(...size);
  return mesh;
}

function kitOr(
  kit: ReadonlyMap<string, THREE.Object3D>,
  name: string,
  fallback: () => THREE.Object3D,
): THREE.Object3D {
  const src = kit.get(name);
  return src === undefined ? fallback() : src.clone();
}

type Placed = { obj: THREE.Object3D; floor: number };

export type PropRenderer = {
  readonly object: THREE.Object3D;
  /** Tiles the level should not draw because a prop stands in for them (the vault door). */
  readonly hiddenTiles: readonly { floor: number; x: number; y: number }[];
  update(
    prev: RunView,
    cur: RunView,
    alpha: number,
    playerTile: { x: number; y: number },
    dtMs: number,
  ): void;
  dispose(): void;
};

export function createProps(b: Building, assets: GameAssets): PropRenderer {
  const object = new THREE.Group();
  const owned: THREE.Material[] = [];
  const at = (o: THREE.Object3D, floor: number, tx: number, ty: number, lift = SLAB_H): Placed => {
    o.position.set(tx + 0.5, floorY(floor) + lift, ty + 0.5);
    object.add(o);
    return { obj: o, floor };
  };

  const loot = b.loot.map((l, i) => {
    const p = at(
      kitOr(assets.kit, `loot_${l.type}`, () => placeholder(LOOT_COLORS[l.type], [0.4, 0.3, 0.4])),
      l.floor,
      l.x,
      l.y,
    );
    p.obj.rotation.y = (i * 37 * Math.PI) / 180;
    return p;
  });
  const keycards = b.keycards.map((k) => {
    const group = new THREE.Group();
    const card = kitOr(assets.kit, `keycard_${k.color}`, () =>
      placeholder(KEYCARD_COLORS[k.color], [0.3, 0.08, 0.2]),
    );
    card.name = 'card';
    card.scale.setScalar(KEYCARD_SCALE);
    card.position.y = KEYCARD_LIFT;
    card.rotation.order = 'YXZ'; // stand it up (X), then spin it about the vertical (Y)
    card.rotation.x = -Math.PI / 2;
    ownMaterials(card);
    card.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        owned.push(m);
        if (m instanceof THREE.MeshLambertMaterial) m.emissive.setHex(KEYCARD_COLORS[k.color]);
        if (m instanceof THREE.MeshLambertMaterial) m.emissiveIntensity = 0.45;
      }
    });
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: KEYCARD_COLORS[k.color],
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    owned.push(ringMaterial);
    const ring = new THREE.Mesh(keycardRing, ringMaterial);
    ring.name = 'ring';
    ring.position.y = 0.03;
    group.add(card, ring);
    return at(group, k.floor, k.x, k.y);
  });
  const cameras = b.cameras.map((c) => {
    const holder = new THREE.Group();
    const body = kitOr(assets.kit, 'security_camera', () =>
      placeholder(CAMERA_COLOR, [0.3, 0.25, 0.3]),
    );
    ownMaterials(body);
    body.traverse((o) => o instanceof THREE.Mesh && owned.push(o.material as THREE.Material));
    body.rotation.y = Math.PI / 2; // lens looks along +z; sim angle 0 is +x
    body.scale.setScalar(CAMERA_SCALE);
    holder.add(body);
    const placed = at(holder, c.floor, c.x, c.y, CAMERA_MOUNT_H);
    const m = cameraMount(b, c);
    holder.position.x += m.dx;
    holder.position.z += m.dy;
    return placed;
  });
  const exits = b.exits.map((e) => {
    const g = new THREE.Group();
    const marker = placeholder(0x22ff88, [0.9, 0.02, 0.9], true);
    owned.push(marker.material as THREE.Material);
    g.add(marker);
    const vehicle = assets.vehicles.get(e.type as ExitType)?.clone();
    if (vehicle !== undefined) {
      const heading = exitHeading(b, e);
      vehicle.rotation.y = yawFor(heading);
      const rad = THREE.MathUtils.degToRad(heading);
      vehicle.position.set(Math.cos(rad) * 0.45, 0, Math.sin(rad) * 0.45);
      g.add(vehicle);
    }
    return { ...at(g, e.floor, e.x, e.y, SLAB_H), vehicle };
  });

  const v = b.vault;
  const vaultSet = assets.vault?.clone() ?? null;
  const vaultMarker = vaultSet === null ? placeholder(0xffd23f, [0.8, 0.08, 0.8], true) : null;
  const door = vaultSet?.getObjectByName('door') ?? null;
  const doorHome = door?.position.clone() ?? new THREE.Vector3();
  const openMode = (door?.userData.open as string | undefined) ?? 'swing';
  if (vaultSet !== null) {
    vaultSet.rotation.y = yawFor(vaultOutside(b));
    vaultSet.scale.set(1, 1.02, 1.04); // proud of the wall faces it replaces, so no z-fighting
    at(vaultSet, v.floor, v.doorX, v.doorY, 0);
  }
  if (vaultMarker !== null) {
    owned.push(vaultMarker.material as THREE.Material);
    at(vaultMarker, v.floor, v.doorX, v.doorY, WALL_H + 0.05);
  }
  let doorOpen = 0;
  let time = 0;

  return {
    object,
    hiddenTiles: vaultSet === null ? [] : [{ floor: v.floor, x: v.doorX, y: v.doorY }],
    update(prev, cur, alpha, playerTile, dtMs) {
      time += dtMs / 1000;
      const floor = cur.player.floor;
      const show = (p: Placed, extra = true): void => {
        p.obj.visible = p.floor === floor && extra;
      };
      loot.forEach((p, i) => show(p, cur.lootTaken[i] !== true));
      keycards.forEach((p, i) => {
        show(p, cur.keycardTaken[i] !== true);
        const card = p.obj.getObjectByName('card');
        if (card !== undefined) {
          card.rotation.y = time * 1.5;
          card.position.y = KEYCARD_LIFT + Math.sin(time * 3 + i) * 0.06;
        }
        const ring = p.obj.getObjectByName('ring');
        if (ring instanceof THREE.Mesh) {
          const pulse = 0.5 + 0.5 * Math.sin(time * 4 + i);
          ring.scale.setScalar(1 + 0.25 * pulse);
          (ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.4 * pulse;
        }
      });
      cameras.forEach((p, i) => {
        const c = cur.cameras[i];
        show(p);
        // A camera rides down with its wall when the wall drops to knee height in the cutaway.
        const cb = b.cameras[i];
        const low = cb !== undefined && isCutaway(cb.x, cb.y, playerTile.x, playerTile.y);
        p.obj.position.y = floorY(p.floor) + (low ? KNEE_H + 0.12 : CAMERA_MOUNT_H);
        if (c === undefined) return;
        const pc = prev.cameras[i];
        p.obj.rotation.y = -THREE.MathUtils.degToRad(
          pc === undefined ? c.angle : lerpAngleDeg(pc.angle, c.angle, alpha),
        );
        p.obj.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const m = o.material as THREE.MeshLambertMaterial;
          if (m.emissive !== undefined)
            m.emissive.setHex(
              c.disabled && Math.floor(time * 5) % 2 === 0 ? CAMERA_DISABLED_COLOR : 0x000000,
            );
        });
      });
      for (const e of exits) {
        show(e);
        e.vehicle?.getObjectByName('rotor')?.rotateY(dtMs * 0.02);
        e.vehicle?.getObjectByName('tailRotor')?.rotateX(dtMs * 0.03);
      }
      if (vaultMarker !== null) vaultMarker.visible = floor === v.floor && !cur.vault.open;
      if (vaultSet !== null) {
        vaultSet.visible = floor === v.floor;
        // Drop to knee height when it stands between the camera and the player, like the walls.
        vaultSet.scale.y = isCutaway(v.doorX, v.doorY, playerTile.x, playerTile.y)
          ? KNEE_H / WALL_H
          : 1.02;
        doorOpen = cur.vault.open ? Math.min(1, doorOpen + dtMs / 1000 / VAULT_OPEN_SECONDS) : 0;
        if (door !== null) {
          const k = doorOpen * doorOpen * (3 - 2 * doorOpen);
          if (openMode === 'slide') door.position.set(doorHome.x + k, doorHome.y, doorHome.z);
          else door.rotation.y = -k * 1.75;
        }
      }
    },
    dispose() {
      for (const m of owned) m.dispose();
      for (const p of loot.concat(keycards)) {
        p.obj.traverse((o) => {
          if (o instanceof THREE.Mesh && o.geometry === box)
            (o.material as THREE.Material).dispose();
        });
      }
    },
  };
}
