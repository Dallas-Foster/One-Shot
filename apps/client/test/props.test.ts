// Props: loot and keycards vanish when taken, the vault set faces out and opens, vehicles at exits.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Tile, createRun, getView, type Building, type RunView } from '@one-job/sim';
import { emptyAssets } from '../src/render/assets';
import {
  createCursor,
  cursorColor,
  CURSOR_BAD,
  CURSOR_NEUTRAL,
  CURSOR_OK,
} from '../src/render/markers';
import {
  KEYCARD_COLORS,
  KEYCARD_LIFT,
  KEYCARD_SCALE,
  CAMERA_STANDOFF,
  cameraMount,
  createProps,
  exitHeading,
  vaultOutside,
  yawFor,
} from '../src/render/props';
import { building1 } from './helpers';
import { loadBuilding } from '../src/game/buildings';
import { realAssets } from './glb';

const b = building1();
const view = (): RunView =>
  getView(createRun(b, { seed: 1, entry: 0, unlockedFloors: 3, mode: 'dry' }));

describe('placement maths', () => {
  it('yawFor turns a +z model to face a sim angle', () => {
    const fwd = (deg: number): THREE.Vector3 =>
      new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), yawFor(deg));
    expect(fwd(0).x).toBeCloseTo(1); // east
    expect(fwd(90).z).toBeCloseTo(1); // south = +z
    expect(fwd(180).x).toBeCloseTo(-1);
  });

  it("building 1's vault door faces away from the vault's loot", () => {
    const out = vaultOutside(b);
    const inside = b.loot.filter((l) => l.inVault);
    const meanY = inside.reduce((s, l) => s + l.y, 0) / inside.length;
    expect(out).toBe(meanY < b.vault.doorY ? 90 : 270);
  });

  it('vehicles point along the longest open run from the exit', () => {
    const tiny: Building = {
      ...b,
      floors: [{ width: 5, height: 3, tiles: [1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1] }],
    };
    expect(exitHeading(tiny, { floor: 0, x: 1, y: 1 })).toBe(0); // open to the east
    expect(tiny.floors[0]?.tiles[1 * 5 + 2]).toBe(Tile.Floor);
  });
});

describe('camera mounts', () => {
  it('hangs every wall camera off its wall, never into another wall, in all three buildings', async () => {
    for (const id of ['building-001', 'building-002', 'building-003']) {
      const bb = await loadBuilding(id);
      bb.cameras.forEach((c, i) => {
        const f = bb.floors[c.floor];
        const tile = f?.tiles[c.y * (f?.width ?? 0) + c.x];
        const m = cameraMount(bb, c);
        if (tile !== Tile.Wall) return;
        const what = `${id} camera ${i}`;
        // Off the wall by the standoff, on one axis, over a tile the player can see.
        expect(Math.abs(m.dx) + Math.abs(m.dy), what).toBeCloseTo(CAMERA_STANDOFF);
        const nx = c.x + Math.sign(m.dx);
        const ny = c.y + Math.sign(m.dy);
        expect([Tile.Wall, Tile.VaultWall], what).not.toContain(
          f?.tiles[ny * (f?.width ?? 0) + nx],
        );
      });
    }
  });

  it('picks the face nearest the middle of the sweep, and leaves floor cameras centred', () => {
    // A wall tile open to the east and the south: sweeping round south (45–135) faces south.
    const W = Tile.Wall;
    const F = Tile.Floor;
    const tiny: Building = {
      ...b,
      floors: [{ width: 3, height: 3, tiles: [W, W, W, W, W, F, W, F, F] }],
    };
    const cam = { floor: 0, x: 1, y: 1, angleMin: 45, angleMax: 135 };
    expect(cameraMount(tiny, cam)).toEqual({ dx: 0, dy: CAMERA_STANDOFF });
    expect(cameraMount(tiny, { ...cam, angleMin: 330, angleMax: 30 })).toEqual({
      dx: CAMERA_STANDOFF,
      dy: 0,
    });
    expect(cameraMount(tiny, { ...cam, x: 2, y: 2 })).toEqual({ dx: 0, dy: 0 });
    // Boxed in on every side: still hung off the wall, in the direction it sweeps.
    const boxed: Building = { ...b, floors: [{ width: 3, height: 3, tiles: Array(9).fill(W) }] };
    expect(cameraMount(boxed, { ...cam, angleMin: 160, angleMax: 200 })).toEqual({
      dx: -CAMERA_STANDOFF,
      dy: 0,
    });
  });
});

describe('createProps', () => {
  it('hides loot and keycards once taken, and shows only the player floor', () => {
    const props = createProps(b, emptyAssets());
    const v = view();
    const taken = {
      ...v,
      lootTaken: v.lootTaken.map((_, i) => i === 0),
      keycardTaken: v.keycardTaken.map(() => true),
    };
    props.update(taken, taken, 1, { x: 0, y: 0 }, 16);
    const visible = props.object.children.filter((c) => c.visible).length;
    const onFloor0 =
      b.loot.filter((l, i) => l.floor === 0 && i !== 0).length +
      b.cameras.filter((c) => c.floor === 0).length +
      b.exits.filter((e) => e.floor === 0).length +
      (b.vault.floor === 0 ? 1 : 0);
    expect(visible).toBe(onFloor0);
    expect(props.hiddenTiles).toEqual([]); // no vault set piece without assets
  });

  it('floats each keycard large over a pulsing ring in its colour', async () => {
    const props = createProps(b, await realAssets());
    const v = view();
    props.update(v, v, 1, { x: 0, y: 0 }, 16);
    const cards: THREE.Object3D[] = [];
    props.object.traverse((o) => {
      if (o.name === 'card') cards.push(o);
    });
    expect(cards).toHaveLength(b.keycards.length);
    cards.forEach((card, i) => {
      expect(card.scale.x).toBe(KEYCARD_SCALE);
      expect(card.position.y).toBeGreaterThan(KEYCARD_LIFT - 0.1);
      const ring = card.parent?.getObjectByName('ring');
      expect(ring).toBeInstanceOf(THREE.Mesh);
      const color = ((ring as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHex();
      expect(color).toBe(KEYCARD_COLORS[b.keycards[i]?.color ?? 'red']);
    });
    props.dispose();
  });

  it('with real assets: vehicles at exits, the vault door tile handed over, and the door opens', async () => {
    const props = createProps(b, await realAssets());
    expect(props.hiddenTiles).toEqual([
      { floor: b.vault.floor, x: b.vault.doorX, y: b.vault.doorY },
    ]);
    expect(props.object.getObjectByName('van')).toBeDefined();
    expect(props.object.getObjectByName('heli')).toBeDefined();
    const door = props.object.getObjectByName('door');
    const v = view();
    const up = { ...v, player: { ...v.player, floor: b.vault.floor } };
    props.update(up, up, 1, { x: 0, y: 0 }, 16);
    expect(door?.rotation.y).toBeCloseTo(0);
    const open = { ...up, vault: { ...up.vault, open: true } };
    for (let i = 0; i < 10; i++) props.update(open, open, 1, { x: 0, y: 0 }, 200);
    expect(Math.abs(door?.rotation.y ?? 0)).toBeGreaterThan(1.5);
  });
});

describe('cursor', () => {
  it('colours the cursor tile by range', () => {
    expect(cursorColor(null)).toBe(CURSOR_NEUTRAL);
    expect(cursorColor(true)).toBe(CURSOR_OK);
    expect(cursorColor(false)).toBe(CURSOR_BAD);
    const c = createCursor();
    const v = view();
    c.update(v, { tile: { x: 3, y: 4 }, reach: false });
    expect(c.object.visible).toBe(true);
    expect(c.object.position.x).toBe(3);
    expect(c.material.color.getHex()).toBe(CURSOR_BAD);
    c.update(v, { tile: null, reach: null });
    expect(c.object.visible).toBe(false);
  });
});
