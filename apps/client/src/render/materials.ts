// Converts loaded glTF materials to the PS2 look (docs/spec-client.md, Lighting): MeshLambertMaterial
// with nearest-filtered low-res textures and vertex colours. Emissive parts (screens, lamps, rare
// masks) keep their glow.
import * as THREE from 'three';

/** Lambert copy of a glTF material: same map, vertex colours, transparency and emission. */
export function toLambert(src: THREE.Material): THREE.MeshLambertMaterial {
  const s = src as Partial<THREE.MeshStandardMaterial>;
  const map = s.map ?? null;
  if (map !== null) {
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.needsUpdate = true;
  }
  const out = new THREE.MeshLambertMaterial({
    name: src.name,
    map,
    color: s.color?.clone() ?? new THREE.Color(0xffffff),
    vertexColors: src.vertexColors,
    transparent: src.transparent,
    opacity: src.opacity,
    depthWrite: src.depthWrite,
    side: src.side,
    alphaTest: src.alphaTest,
  });
  if (s.emissive !== undefined && s.emissive.getHex() !== 0) {
    out.emissive.copy(s.emissive);
    out.emissiveIntensity = s.emissiveIntensity ?? 1;
  }
  return out;
}

/** Swap every mesh material under root for its Lambert version (shared sources map to one copy). */
export function lambertise(root: THREE.Object3D): void {
  const done = new Map<THREE.Material, THREE.MeshLambertMaterial>();
  const swap = (m: THREE.Material): THREE.Material => {
    if (m instanceof THREE.MeshLambertMaterial) return m;
    let out = done.get(m);
    if (out === undefined) {
      out = toLambert(m);
      done.set(m, out);
      m.dispose();
    }
    return out;
  };
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
}

/** Give a clone its own materials, so tinting one copy does not tint the others. */
export function ownMaterials(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
  });
}

/** Dispose every geometry and material under root. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
  });
}
