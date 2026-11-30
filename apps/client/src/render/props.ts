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
  const keycards = b.keycards.map((k) =>
    at(
      kitOr(assets.kit, `keycard_${k.color}`, () =>
        placeholder(k.color === 'red' ? 0xff3b30 : 0x3b82ff, [0.3, 0.08, 0.2]),
      ),
      k.floor,
      k.x,
      k.y,
      SLAB_H + 0.2,
    ),
  );
  const cameras = b.cameras.map((c) => {
    const holder = new THREE.Group();
    const body = kitOr(assets.kit, 'security_camera', () =>
      placeholder(CAMERA_COLOR, [0.3, 0.25, 0.3]),
    );
    ownMaterials(body);
    body.traverse((o) => o instanceof THREE.Mesh && owned.push(o.material as THREE.Material));
    body.rotation.y = Math.PI / 2; // lens looks along +z; sim angle 0 is +x
    holder.add(body);
    return at(holder, c.floor, c.x, c.y, CAMERA_MOUNT_H);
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
        p.obj.rotation.y = time * 1.5;
        p.obj.position.y = floorY(p.floor) + SLAB_H + 0.2 + Math.sin(time * 3 + i) * 0.04;
      });
      cameras.forEach((p, i) => {
        const c = cur.cameras[i];
        show(p);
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
