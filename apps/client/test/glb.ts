// Loads the real generated .glb files in tests (Vite ?inline gives a base64 data URL).
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import crewUrl from '../public/assets/models/crew.glb?inline';
import guardUrl from '../public/assets/models/guard.glb?inline';
import kitUrl from '../public/assets/models/kit.glb?inline';
import masksUrl from '../public/assets/models/masks.glb?inline';
import policeUrl from '../public/assets/models/police.glb?inline';
import vault1Url from '../public/assets/models/vault-001.glb?inline';
import vehiclesUrl from '../public/assets/models/vehicles.glb?inline';
import { emptyAssets, namedRoots, prepare, type GameAssets } from '../src/render/assets';

const URLS = {
  crew: crewUrl,
  guard: guardUrl,
  police: policeUrl,
  masks: masksUrl,
  kit: kitUrl,
  vehicles: vehiclesUrl,
  'vault-001': vault1Url,
} as const;

type Json = Record<string, unknown>;

/**
 * Rewrite a .glb without texture references: images need browser APIs that Node lacks. Geometry,
 * skins, animations, node names and extras are untouched.
 */
export function stripTextures(glb: Uint8Array): ArrayBuffer {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen))) as Json;
  delete json.images;
  delete json.textures;
  delete json.samplers;
  for (const m of (json.materials as Json[] | undefined) ?? [])
    delete (m.pbrMetallicRoughness as Json | undefined)?.baseColorTexture;
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = Math.ceil(text.length / 4) * 4;
  const bin = glb.subarray(20 + jsonLen);
  const out = new Uint8Array(20 + padded + bin.length);
  const o = new DataView(out.buffer);
  o.setUint32(0, 0x46546c67, true);
  o.setUint32(4, 2, true);
  o.setUint32(8, out.length, true);
  o.setUint32(12, padded, true);
  o.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20);
  out.fill(0x20, 20 + text.length, 20 + padded);
  out.set(bin, 20 + padded);
  return out.buffer;
}

/** Parse one real model file. */
export async function loadGlb(name: keyof typeof URLS): Promise<GLTF> {
  const url = URLS[name];
  const bin = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  return prepare(await new GLTFLoader().parseAsync(stripTextures(bin), ''));
}

/** GameAssets built from the real files (textures left out). */
export async function realAssets(): Promise<GameAssets> {
  const [crew, guard, police, masks, kit, vehicles, vault] = await Promise.all([
    loadGlb('crew'),
    loadGlb('guard'),
    loadGlb('police'),
    loadGlb('masks'),
    loadGlb('kit'),
    loadGlb('vehicles'),
    loadGlb('vault-001'),
  ]);
  return {
    ...emptyAssets(),
    characters: {
      crew: { scene: crew.scene, clips: crew.animations },
      guard: { scene: guard.scene, clips: guard.animations },
      police: { scene: police.scene, clips: police.animations },
    },
    masks: namedRoots(masks.scene),
    kit: namedRoots(kit.scene),
    vehicles: namedRoots(vehicles.scene),
    vault: vault.scene.children[0] ?? null,
  };
}
