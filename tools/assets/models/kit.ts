// The modular building kit in one kit.glb: one root node per piece, named by piece, laid out on a
// grid for previewing (the client clones by name and places each copy itself).
import { GltfDoc } from '../lib/glb';
import { ARCH_PIECES } from './kit-arch';
import { Piece, addPieceMesh, addSharedMaterials, type PieceDef } from './kit-common';
import { FURNITURE_PIECES } from './kit-furniture';
import { PROP_PIECES } from './kit-props';

export const KIT_PIECES: readonly PieceDef[] = [
  ...ARCH_PIECES,
  ...FURNITURE_PIECES,
  ...PROP_PIECES,
];

export function kitGlb(): { glb: Uint8Array; triangles: Record<string, number> } {
  const doc = new GltfDoc();
  const mats = addSharedMaterials(doc);
  const triangles: Record<string, number> = {};
  KIT_PIECES.forEach((def, i) => {
    const p = new Piece();
    def.build(p);
    triangles[def.name] = p.triangles;
    const node = doc.addNode({
      name: def.name,
      mesh: addPieceMesh(doc, mats, def.name, p),
      translation: [(i % 10) * 2, 0, Math.floor(i / 10) * 2],
      extras: def.extras,
    });
    doc.addToScene(node);
  });
  return { glb: doc.toGlb(), triangles };
}
