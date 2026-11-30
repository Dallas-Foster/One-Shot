// Shared materials and the Piece helper for the building kit, vault sets and vehicles. A piece is
// one mesh with a primitive per material. Textures are external PNGs next to the models folder,
// so every .glb that uses them shares the same files. Tile = 1 unit, floor at y = 0, origin at
// the tile centre; walls are WALL_H tall to match the level renderer.
import { GltfDoc } from '../lib/glb';
import type { Mat4 } from '../lib/mat';
import { MeshBuilder, type Rgb } from '../lib/mesh';

export const WALL_H = 1.3;
export const DOOR_H = 1.17;
export const SLAB = 0.1;
export const WHITE: Rgb = [255, 255, 255];

export const MATERIALS = [
  'plaster',
  'floor',
  'metal',
  'marble',
  'glass',
  'wood',
  'carpet',
  'concrete',
  'paint',
  'light',
] as const;
export type MatName = (typeof MATERIALS)[number];

const TEXTURE_OF: Partial<Record<MatName, string>> = {
  plaster: 'wall',
  floor: 'floor',
  metal: 'metal',
  marble: 'marble',
  glass: 'glass',
  wood: 'wood',
  carpet: 'carpet',
  concrete: 'concrete',
};

/** Texture file names (in public/assets/textures) used by the shared materials. */
export function textureNames(): string[] {
  return [...new Set(Object.values(TEXTURE_OF))];
}

export function addSharedMaterials(doc: GltfDoc): Record<MatName, number> {
  const out = {} as Record<MatName, number>;
  for (const name of MATERIALS) {
    const tex = TEXTURE_OF[name];
    out[name] = doc.addMaterial({
      name,
      texture: tex === undefined ? undefined : `../textures/${tex}.png`,
      alpha: name === 'glass' ? 'BLEND' : undefined,
      color: name === 'glass' ? [1, 1, 1, 0.55] : undefined,
      emissive: name === 'light' ? [0.9, 0.75, 0.5] : undefined,
      metallic: name === 'metal' ? 0.5 : undefined,
      roughness: name === 'metal' ? 0.5 : undefined,
      doubleSided: name === 'glass',
    });
  }
  return out;
}

export class Piece {
  // Every material's builder exists up front so a piece-wide transform reaches all of them;
  // empty ones are dropped when the mesh is written.
  private parts = new Map<MatName, MeshBuilder>(MATERIALS.map((m) => [m, new MeshBuilder()]));

  /** The builder for one material (texture repeats once per unit). */
  m(name: MatName): MeshBuilder {
    const mb = this.parts.get(name);
    if (mb === undefined) throw new Error(`unknown material ${name}`);
    return mb;
  }

  /** Run fn with m applied to every material's builder. */
  with(m: Mat4, fn: () => void): void {
    for (const mb of this.parts.values()) mb.push(m);
    try {
      fn();
    } finally {
      for (const mb of this.parts.values()) mb.pop();
    }
  }

  get triangles(): number {
    let n = 0;
    for (const mb of this.parts.values()) n += mb.triangles;
    return n;
  }

  entries(): [MatName, MeshBuilder][] {
    return [...this.parts.entries()];
  }
}

export type PieceDef = {
  name: string;
  build: (p: Piece) => void;
  extras?: Record<string, unknown>;
};

/** Add a built piece as a mesh; returns the mesh index. */
export function addPieceMesh(
  doc: GltfDoc,
  mats: Record<MatName, number>,
  name: string,
  p: Piece,
): number {
  return doc.addMesh(
    name,
    p
      .entries()
      .map(([mat, mb]) => ({ mb, material: mats[mat], uv: TEXTURE_OF[mat] !== undefined })),
  );
}
