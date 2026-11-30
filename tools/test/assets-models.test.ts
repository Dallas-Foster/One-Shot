// Generated models: budgets from docs/build-plan.md section 14, structure the client relies on
// (bone names, clip names, node names, extras), and valid glTF binary framing.
import { describe, expect, it } from 'vitest';
import { GltfDoc, readGlbJson } from '../assets/lib/glb';
import { MeshBuilder } from '../assets/lib/mesh';
import { CLIPS } from '../assets/models/anims';
import { characterGlb } from '../assets/models/characters';
import { KIT_PIECES, kitGlb } from '../assets/models/kit';
import { CATALOG_MASK_IDS } from '../../packages/shared/src/catalog';
import { DECOR } from '../../packages/shared/src/decor';
import { MASKS, masksGlb } from '../assets/models/masks';
import { BONES } from '../assets/models/rig';
import { VAULTS, vaultGlb } from '../assets/models/vaults';
import { VEHICLES, vehiclesGlb } from '../assets/models/vehicles';

type Json = Record<string, unknown>;
const arr = (j: Json, k: string): Json[] => (j[k] as Json[] | undefined) ?? [];
const names = (j: Json, k: string): string[] => arr(j, k).map((n) => String(n.name));

describe('mesh builder', () => {
  it('builds boxes with outward normals and counts triangles', () => {
    const mb = new MeshBuilder();
    mb.box([-1, -1, -1], [1, 1, 1], [255, 255, 255]);
    expect(mb.triangles).toBe(12);
    for (let v = 0; v < mb.positions.length / 3; v++) {
      const p = mb.positions.slice(v * 3, v * 3 + 3);
      const n = mb.normals.slice(v * 3, v * 3 + 3);
      expect(p[0]! * n[0]! + p[1]! * n[1]! + p[2]! * n[2]!).toBeGreaterThan(0);
    }
  });

  it('lofts n sides × (rings − 1) quads plus two caps', () => {
    const mb = new MeshBuilder();
    mb.loft(
      [
        { y: 0, rx: 1 },
        { y: 1, rx: 1 },
        { y: 2, rx: 0.5 },
      ],
      8,
      [0, 0, 0],
    );
    expect(mb.triangles).toBe(8 * 2 * 2 + 8 * 2);
  });
});

describe('glb writer', () => {
  it('frames JSON and BIN chunks on 4-byte boundaries', () => {
    const doc = new GltfDoc();
    const mb = new MeshBuilder();
    mb.cube([0, 0, 0], [1, 1, 1], [10, 20, 30]);
    const mesh = doc.addMesh('cube', [{ mb, material: doc.addMaterial({ name: 'm' }) }]);
    doc.addToScene(doc.addNode({ name: 'cube', mesh }));
    const glb = doc.toGlb();
    const dv = new DataView(glb.buffer);
    expect(dv.getUint32(8, true)).toBe(glb.byteLength);
    expect(glb.byteLength % 4).toBe(0);
    const json = readGlbJson(glb);
    const pos = arr(json, 'accessors')[0];
    expect(pos?.min).toEqual([-0.5, -0.5, -0.5]);
    expect(pos?.max).toEqual([0.5, 0.5, 0.5]);
  });
});

describe('characters', () => {
  for (const kind of ['crew', 'guard', 'police'] as const) {
    it(`${kind}: 1,000–3,000 triangles, full rig and the six clips`, () => {
      const { glb, triangles } = characterGlb(kind);
      expect(triangles).toBeGreaterThanOrEqual(1000);
      expect(triangles).toBeLessThanOrEqual(3000);
      const json = readGlbJson(glb);
      expect(names(json, 'nodes')).toEqual(expect.arrayContaining(BONES.map((b) => b.name)));
      expect(names(json, 'animations')).toEqual([
        'idle',
        'walk',
        'run',
        'sneak',
        'interact',
        'caught',
      ]);
      const skin = arr(json, 'skins')[0];
      expect((skin?.joints as number[]).length).toBe(BONES.length);
    });
  }

  it('only the caught clip plays once', () => {
    expect(CLIPS.filter((c) => !c.loop).map((c) => c.name)).toEqual(['caught']);
  });

  it('is deterministic', () => {
    expect(characterGlb('guard').glb).toEqual(characterGlb('guard').glb);
  });
});

describe('masks', () => {
  it('has 16 unique ids: default, 4 Loot, 5 premium, 3 rare, 3 founder', () => {
    const ids = MASKS.map((m) => m.id);
    expect(new Set(ids).size).toBe(16);
    expect(MASKS.filter((m) => m.tier === 'default')).toHaveLength(1);
    expect(MASKS.filter((m) => m.tier === 'loot')).toHaveLength(4);
    expect(MASKS.filter((m) => m.tier === 'premium')).toHaveLength(5);
    expect(MASKS.filter((m) => m.tier === 'rare')).toHaveLength(3);
    expect(MASKS.filter((m) => m.tier === 'founder')).toHaveLength(3);
  });

  it('matches the shop catalog, in order', () => {
    expect(MASKS.map((m) => m.id)).toEqual(CATALOG_MASK_IDS);
  });

  it('keeps every mask within 200–600 triangles and names nodes by id', () => {
    const { glb, triangles } = masksGlb();
    for (const m of MASKS) {
      expect(triangles[m.id], m.id).toBeGreaterThanOrEqual(200);
      expect(triangles[m.id], m.id).toBeLessThanOrEqual(600);
    }
    const nodes = arr(readGlbJson(glb), 'nodes');
    expect(nodes.map((n) => n.name)).toEqual(MASKS.map((m) => m.id));
    const rare = nodes
      .filter((n) => (n.extras as Json | undefined)?.rare === true)
      .map((n) => n.name);
    expect(rare).toEqual(['gold-bar', 'neon-oni', 'mirror']);
  });
});

describe('kit, vaults and vehicles', () => {
  it('has about 60 named kit pieces including the props the game places', () => {
    expect(KIT_PIECES.length).toBeGreaterThanOrEqual(60);
    const json = readGlbJson(kitGlb().glb);
    const n = names(json, 'nodes');
    expect(new Set(n).size).toBe(n.length);
    for (const piece of [
      'loot_cash',
      'loot_bonds',
      'loot_gold',
      'keycard_red',
      'keycard_blue',
      'security_camera',
      'wall_block',
      'door_wood',
      'stairs_up',
      'desk',
      'crate_small',
    ]) {
      expect(n).toContain(piece);
    }
    expect(names(json, 'images')).toBeDefined();
    expect(arr(json, 'images').map((i) => i.uri)).toEqual(
      expect.arrayContaining(['../textures/wall.png', '../textures/marble.png']),
    );
  });

  it('has one vault set per building, each with a door node that knows how it opens', () => {
    expect(VAULTS.map((v) => v.id)).toEqual(['vault-001', 'vault-002', 'vault-003', 'vault-004']);
    for (const v of VAULTS) {
      const nodes = arr(readGlbJson(vaultGlb(v).glb), 'nodes');
      const door = nodes.find((n) => n.name === 'door');
      expect((door?.extras as Json | undefined)?.open).toMatch(/^(swing|slide)$/);
    }
  });

  it('has a van, a helicopter with rotors and a boat', () => {
    const n = names(readGlbJson(vehiclesGlb().glb), 'nodes');
    expect(n).toEqual(expect.arrayContaining(['van', 'heli', 'rotor', 'tailRotor', 'boat']));
  });
});

describe('decor catalog', () => {
  it('names only models the kit and vehicles files contain', () => {
    const kit = new Set(KIT_PIECES.map((p) => p.name));
    const vehicles = new Set<string>(VEHICLES);
    for (const [kind, def] of Object.entries(DECOR)) {
      const has = def.source === 'kit' ? kit.has(def.model) : vehicles.has(def.model);
      expect(has, `${kind} → ${def.source}/${def.model}`).toBe(true);
    }
  });
});
