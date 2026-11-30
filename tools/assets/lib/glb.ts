// Minimal glTF 2.0 binary (.glb) writer: indexed meshes with vertex colours, optional UVs and
// rigid skinning, materials (with external texture URIs), node trees, skins and animations.
// Colours are given in sRGB and stored linear, as glTF requires.
import type { MeshBuilder } from './mesh';
import type { Mat4, Quat, V3 } from './mat';

type Json = Record<string, unknown>;

export type MaterialDef = {
  name: string;
  color?: readonly [number, number, number, number]; // linear RGBA factor
  texture?: string; // URI relative to the .glb
  alpha?: 'BLEND' | 'MASK';
  emissive?: readonly [number, number, number];
  metallic?: number;
  roughness?: number;
  doubleSided?: boolean;
};

export type NodeDef = {
  name: string;
  mesh?: number;
  skin?: number;
  translation?: V3;
  rotation?: Quat;
  scale?: V3;
  children?: number[];
  extras?: Json;
};

export type Channel = {
  node: number;
  path: 'rotation' | 'translation';
  times: readonly number[];
  values: readonly number[]; // 4 per key for rotation, 3 for translation
};

export function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export class GltfDoc {
  private chunks: Uint8Array[] = [];
  private byteLength = 0;
  private bufferViews: Json[] = [];
  private accessors: Json[] = [];
  private meshes: Json[] = [];
  private materials: Json[] = [];
  private images: Json[] = [];
  private textures: Json[] = [];
  private nodes: Json[] = [];
  private skins: Json[] = [];
  private animations: Json[] = [];
  private sceneNodes: number[] = [];
  private textureByUri = new Map<string, number>();

  private view(bytes: Uint8Array, target?: number): number {
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad > 0) {
      this.chunks.push(new Uint8Array(pad));
      this.byteLength += pad;
    }
    const view: Json = { buffer: 0, byteOffset: this.byteLength, byteLength: bytes.byteLength };
    if (target !== undefined) view.target = target;
    this.chunks.push(bytes);
    this.byteLength += bytes.byteLength;
    this.bufferViews.push(view);
    return this.bufferViews.length - 1;
  }

  private accessor(
    data: Float32Array | Uint8Array | Uint16Array | Uint32Array,
    type: string,
    extra: Json = {},
    target?: number,
  ): number {
    const componentType =
      data instanceof Float32Array
        ? 5126
        : data instanceof Uint8Array
          ? 5121
          : data instanceof Uint16Array
            ? 5123
            : 5125;
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type] ?? 1;
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    this.accessors.push({
      bufferView: this.view(bytes, target),
      componentType,
      count: data.length / size,
      type,
      ...extra,
    });
    return this.accessors.length - 1;
  }

  addMaterial(m: MaterialDef): number {
    const pbr: Json = {
      baseColorFactor: m.color ?? [1, 1, 1, 1],
      metallicFactor: m.metallic ?? 0,
      roughnessFactor: m.roughness ?? 1,
    };
    if (m.texture !== undefined) pbr.baseColorTexture = { index: this.texture(m.texture) };
    const mat: Json = { name: m.name, pbrMetallicRoughness: pbr };
    if (m.alpha !== undefined) mat.alphaMode = m.alpha;
    if (m.emissive !== undefined) mat.emissiveFactor = m.emissive;
    if (m.doubleSided === true) mat.doubleSided = true;
    this.materials.push(mat);
    return this.materials.length - 1;
  }

  private texture(uri: string): number {
    const known = this.textureByUri.get(uri);
    if (known !== undefined) return known;
    this.images.push({ uri });
    // NEAREST filtering and REPEAT wrapping: crunchy low-res texels.
    this.textures.push({ source: this.images.length - 1, sampler: 0 });
    const index = this.textures.length - 1;
    this.textureByUri.set(uri, index);
    return index;
  }

  /** A mesh with one primitive per (builder, material) pair. Empty builders are skipped. */
  addMesh(
    name: string,
    parts: { mb: MeshBuilder; material: number; skinned?: boolean; uv?: boolean }[],
  ): number {
    const primitives = parts.filter((p) => p.mb.triangles > 0).map((p) => this.primitive(p));
    this.meshes.push({ name, primitives });
    return this.meshes.length - 1;
  }

  private primitive(p: {
    mb: MeshBuilder;
    material: number;
    skinned?: boolean;
    uv?: boolean;
  }): Json {
    const mb = p.mb;
    const keyToIndex = new Map<string, number>();
    const pos: number[] = [];
    const nrm: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const jnt: number[] = [];
    const idx: number[] = [];
    const n = mb.positions.length / 3;
    for (let v = 0; v < n; v++) {
      const P = mb.positions.slice(v * 3, v * 3 + 3).map((x) => Math.round(x * 1e5) / 1e5);
      const N = mb.normals.slice(v * 3, v * 3 + 3).map((x) => Math.round(x * 1e4) / 1e4);
      const C = mb.colors.slice(v * 3, v * 3 + 3);
      const U =
        p.uv === true ? mb.uvs.slice(v * 2, v * 2 + 2).map((x) => Math.round(x * 1e4) / 1e4) : [];
      const J = mb.joints[v] ?? 0;
      const key = `${P.join(',')}|${N.join(',')}|${C.join(',')}|${U.join(',')}|${p.skinned === true ? J : 0}`;
      let i = keyToIndex.get(key);
      if (i === undefined) {
        i = pos.length / 3;
        keyToIndex.set(key, i);
        pos.push(...P);
        nrm.push(...N);
        for (const c of C) col.push(Math.round(srgbToLinear(c) * 255));
        col.push(255);
        uv.push(...U);
        jnt.push(J, 0, 0, 0);
      }
      idx.push(i);
    }
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i++) {
      const k = i % 3;
      min[k] = Math.min(min[k] ?? 0, pos[i] ?? 0);
      max[k] = Math.max(max[k] ?? 0, pos[i] ?? 0);
    }
    const attributes: Json = {
      POSITION: this.accessor(new Float32Array(pos), 'VEC3', { min, max }, 34962),
      NORMAL: this.accessor(new Float32Array(nrm), 'VEC3', {}, 34962),
      COLOR_0: this.accessor(new Uint8Array(col), 'VEC4', { normalized: true }, 34962),
    };
    if (p.uv === true)
      attributes.TEXCOORD_0 = this.accessor(new Float32Array(uv), 'VEC2', {}, 34962);
    if (p.skinned === true) {
      attributes.JOINTS_0 = this.accessor(new Uint8Array(jnt), 'VEC4', {}, 34962);
      const w = new Uint8Array(jnt.length);
      for (let i = 0; i < w.length; i += 4) w[i] = 255;
      attributes.WEIGHTS_0 = this.accessor(w, 'VEC4', { normalized: true }, 34962);
    }
    const indices = pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
    return {
      attributes,
      indices: this.accessor(indices, 'SCALAR', {}, 34963),
      material: p.material,
    };
  }

  addNode(n: NodeDef): number {
    const node: Json = { name: n.name };
    if (n.mesh !== undefined) node.mesh = n.mesh;
    if (n.skin !== undefined) node.skin = n.skin;
    if (n.translation !== undefined) node.translation = n.translation;
    if (n.rotation !== undefined) node.rotation = n.rotation;
    if (n.scale !== undefined) node.scale = n.scale;
    if (n.children !== undefined && n.children.length > 0) node.children = n.children;
    if (n.extras !== undefined) node.extras = n.extras;
    this.nodes.push(node);
    return this.nodes.length - 1;
  }

  /** Set a node's children after the fact (children are often made after their parent). */
  setChildren(node: number, children: number[]): void {
    const n = this.nodes[node];
    if (n !== undefined && children.length > 0) n.children = children;
  }

  addSkin(joints: number[], inverseBind: readonly Mat4[], skeleton: number): number {
    const ibm = this.accessor(new Float32Array(inverseBind.flat()), 'MAT4');
    this.skins.push({ joints, inverseBindMatrices: ibm, skeleton });
    return this.skins.length - 1;
  }

  addAnimation(name: string, channels: readonly Channel[], extras?: Json): void {
    const samplers: Json[] = [];
    const chans: Json[] = [];
    for (const c of channels) {
      const times = new Float32Array(c.times);
      const input = this.accessor(times, 'SCALAR', {
        min: [Math.min(...c.times)],
        max: [Math.max(...c.times)],
      });
      const output = this.accessor(
        new Float32Array(c.values),
        c.path === 'rotation' ? 'VEC4' : 'VEC3',
      );
      samplers.push({ input, output, interpolation: 'LINEAR' });
      chans.push({ sampler: samplers.length - 1, target: { node: c.node, path: c.path } });
    }
    const anim: Json = { name, samplers, channels: chans };
    if (extras !== undefined) anim.extras = extras;
    this.animations.push(anim);
  }

  addToScene(...nodes: number[]): void {
    this.sceneNodes.push(...nodes);
  }

  toJson(): Json {
    const json: Json = {
      asset: { version: '2.0', generator: 'ONE JOB tools/assets' },
      scene: 0,
      scenes: [{ nodes: this.sceneNodes }],
      nodes: this.nodes,
      buffers: [{ byteLength: this.paddedLength() }],
      bufferViews: this.bufferViews,
      accessors: this.accessors,
    };
    if (this.meshes.length > 0) json.meshes = this.meshes;
    if (this.materials.length > 0) json.materials = this.materials;
    if (this.textures.length > 0) {
      json.images = this.images;
      json.textures = this.textures;
      json.samplers = [{ magFilter: 9728, minFilter: 9728, wrapS: 10497, wrapT: 10497 }];
    }
    if (this.skins.length > 0) json.skins = this.skins;
    if (this.animations.length > 0) json.animations = this.animations;
    return json;
  }

  private paddedLength(): number {
    return Math.ceil(this.byteLength / 4) * 4;
  }

  toGlb(): Uint8Array {
    const jsonText = JSON.stringify(this.toJson());
    const jsonBytes = new TextEncoder().encode(jsonText);
    const jsonLen = Math.ceil(jsonBytes.length / 4) * 4;
    const binLen = this.paddedLength();
    const total = 12 + 8 + jsonLen + 8 + binLen;
    const out = new Uint8Array(total);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); // 'glTF'
    dv.setUint32(4, 2, true);
    dv.setUint32(8, total, true);
    dv.setUint32(12, jsonLen, true);
    dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
    out.set(jsonBytes, 20);
    out.fill(0x20, 20 + jsonBytes.length, 20 + jsonLen);
    const binStart = 20 + jsonLen;
    dv.setUint32(binStart, binLen, true);
    dv.setUint32(binStart + 4, 0x004e4942, true); // 'BIN\0'
    let o = binStart + 8;
    for (const c of this.chunks) {
      out.set(c, o);
      o += c.byteLength;
    }
    return out;
  }
}

/** Read the JSON chunk back out of a .glb (used by tests). */
export function readGlbJson(glb: Uint8Array): Json {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a glb');
  const len = dv.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + len))) as Json;
}
