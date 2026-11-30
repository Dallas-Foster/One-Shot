// The shop's character preview (docs/spec-client.md, Shop: "preview on a rotating character"): the
// crew model in its idle clip, wearing the mask being looked at, turning slowly on a small
// low-resolution canvas of its own (the run's canvas stays hidden on menu screens). Without
// models it shows a placeholder block, so the shop still works offline or before assets load.
import * as THREE from 'three';
import type { GameAssets } from './assets';
import { ModelBody } from './actors';
import { disposeTree } from './materials';

/** Internal resolution; CSS scales it up with pixelated sampling to match the PS2 look. */
export const PREVIEW_SIZE = { width: 120, height: 160 } as const;
/** One full turn every this many seconds. */
export const TURN_SECONDS = 8;

/** Turntable angle in radians at t seconds (front-facing at 0). */
export function turntableAngle(tSec: number): number {
  const turns = tSec / TURN_SECONDS;
  return (turns - Math.floor(turns)) * Math.PI * 2;
}

export type Preview = {
  readonly canvas: HTMLCanvasElement;
  readonly maskId: string;
  setMask(id: string): void;
  dispose(): void;
};

export type PreviewDeps = {
  /** Defaults to requestAnimationFrame / cancelAnimationFrame. */
  raf?: (cb: (ms: number) => void) => number;
  caf?: (id: number) => void;
  /** Tests pass a fake; defaults to a WebGLRenderer on a new canvas. */
  renderer?: {
    domElement: HTMLCanvasElement;
    render(s: THREE.Scene, c: THREE.Camera): void;
    dispose(): void;
  };
};

export function createPreview(assets: GameAssets, maskId: string, deps: PreviewDeps = {}): Preview {
  const raf = deps.raf ?? ((cb) => requestAnimationFrame(cb));
  const caf = deps.caf ?? ((id) => cancelAnimationFrame(id));
  const renderer = deps.renderer ?? makeRenderer();
  const canvas = renderer.domElement;
  canvas.classList.add('preview-canvas');

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffc58a, 0x1f3a44, 1.6)); // sodium above, teal below
  const key = new THREE.DirectionalLight(0xfff1dc, 1.4);
  key.position.set(1.5, 2.5, 2);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(30, PREVIEW_SIZE.width / PREVIEW_SIZE.height, 0.1, 20);
  camera.position.set(0, 1.2, 3);
  camera.lookAt(0, 0.9, 0);
  /** Frame the upper body from the model's own size: the mask is what is for sale. */
  const frameOn = (o: THREE.Object3D): void => {
    const box = new THREE.Box3().setFromObject(o);
    if (box.isEmpty()) return;
    const h = box.max.y - box.min.y;
    const target = box.max.y - h * 0.22;
    camera.position.set(0, target + h * 0.06, h * 1.25);
    camera.lookAt(0, target, 0);
  };

  const turntable = new THREE.Group();
  scene.add(turntable);
  let current = maskId;
  let body: ModelBody | null = null;
  let block: THREE.Mesh | null = null;

  const dress = (id: string): void => {
    body?.dispose();
    if (body !== null) turntable.remove(body.group);
    body = null;
    const crew = assets.characters.crew;
    if (crew !== undefined) {
      body = new ModelBody(crew, assets.masks, id);
      body.model.rotation.y = 0; // face the camera at angle 0
      turntable.add(body.group);
      frameOn(body.model);
    } else if (block === null) {
      block = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 1.7, 0.3),
        new THREE.MeshLambertMaterial({ color: 0x2c2d33 }),
      );
      block.position.y = 0.85;
      turntable.add(block);
    }
  };
  dress(current);

  let last: number | null = null;
  let frame = 0;
  const loop = (ms: number): void => {
    const dt = last === null ? 0 : Math.min(0.1, (ms - last) / 1000);
    last = ms;
    turntable.rotation.y = turntableAngle(ms / 1000);
    body?.tick(dt, ms / 1000);
    renderer.render(scene, camera);
    frame = raf(loop);
  };
  frame = raf(loop);

  return {
    canvas,
    get maskId() {
      return current;
    },
    setMask(id) {
      if (id === current) return;
      current = id;
      dress(id);
    },
    dispose() {
      caf(frame);
      body?.dispose();
      if (block !== null) disposeTree(block);
      renderer.dispose();
    },
  };
}

function makeRenderer(): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ antialias: false, alpha: true });
  r.setPixelRatio(1);
  r.setSize(PREVIEW_SIZE.width, PREVIEW_SIZE.height, false);
  return r;
}
