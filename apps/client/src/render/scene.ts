// Three.js scene, renderer and camera (docs/spec-client.md, Rendering).
// The world renders into an 854×480 target, which is drawn to the canvas with nearest filtering
// and letterboxed to the render aspect. The camera is orthographic and isometric, following a
// target point with smoothing, with three fixed zoom levels.
import * as THREE from 'three';
import type { SceneLights } from './alarm';
import {
  RENDER_ASPECT,
  RENDER_H,
  RENDER_W,
  cameraOffset,
  clientToNdc,
  fitLetterbox,
  followAlpha,
  pickGround,
} from './view-math';

/** Visible world height in tiles at each zoom level. */
export const ZOOM_LEVELS: readonly number[] = [10, 14, 20];
const DEFAULT_ZOOM = 1;
const CAMERA_YAW_DEG = 45;
const CAMERA_PITCH_DEG = 35;
const CAMERA_DISTANCE = 60;
const FOLLOW_RATE = 8; // per second

export type GameScene = {
  readonly scene: THREE.Scene;
  readonly camera: THREE.OrthographicCamera;
  readonly renderer: THREE.WebGLRenderer;
  /** Ambient and directional light (the alarm wash recolours them). */
  readonly lights: SceneLights;
  /** Ease the camera towards a world point; snap jumps straight there. */
  follow(target: THREE.Vector3, dtMs: number, snap?: boolean): void;
  /** Change zoom level by step (+1 = further out). */
  zoom(step: number): void;
  /** Ground point under a client pixel on the plane y = planeY, or null. */
  pick(clientX: number, clientY: number, planeY: number): { x: number; z: number } | null;
  render(): void;
  /** Draw calls in the last render (world + upscale). */
  drawCalls(): number;
  dispose(): void;
};

export function createScene(canvas: HTMLCanvasElement): GameScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(1);
  renderer.info.autoReset = false;

  const target = new THREE.WebGLRenderTarget(RENDER_W, RENDER_H, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
  });

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d12);
  const ambient = new THREE.AmbientLight(0xffffff, 1.1);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xfff1dd, 2.0);
  sun.position.set(-4, 10, 2); // light direction is position → origin
  scene.add(sun);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const offset = cameraOffset(CAMERA_YAW_DEG, CAMERA_PITCH_DEG, CAMERA_DISTANCE);
  const focus = new THREE.Vector3();
  let zoomIndex = DEFAULT_ZOOM;

  const applyZoom = (): void => {
    const halfH = (ZOOM_LEVELS[zoomIndex] ?? 14) / 2;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.left = -halfH * RENDER_ASPECT;
    camera.right = halfH * RENDER_ASPECT;
    camera.updateProjectionMatrix();
  };
  const placeCamera = (): void => {
    camera.position.copy(focus).add(offset);
    camera.lookAt(focus);
    camera.updateMatrixWorld();
  };
  applyZoom();
  placeCamera();

  // Full-screen quad that upscales the low-res target. T20's PS2 pass replaces this material.
  const blitScene = new THREE.Scene();
  const blitCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blitMaterial = new THREE.MeshBasicMaterial({
    map: target.texture,
    depthTest: false,
    depthWrite: false,
  });
  const blitGeometry = new THREE.PlaneGeometry(2, 2);
  blitScene.add(new THREE.Mesh(blitGeometry, blitMaterial));

  const resize = (): void => {
    const { width, height } = fitLetterbox(window.innerWidth, window.innerHeight);
    renderer.setSize(width, height);
  };
  resize();
  window.addEventListener('resize', resize);

  return {
    scene,
    camera,
    renderer,
    lights: { ambient, sun },
    follow(t, dtMs, snap = false) {
      if (snap) focus.copy(t);
      else focus.lerp(t, followAlpha(dtMs, FOLLOW_RATE));
      placeCamera();
    },
    zoom(step) {
      zoomIndex = Math.min(Math.max(zoomIndex + step, 0), ZOOM_LEVELS.length - 1);
      applyZoom();
    },
    pick(clientX, clientY, planeY) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      return pickGround(camera, clientToNdc(clientX, clientY, rect), planeY);
    },
    render() {
      renderer.info.reset();
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(blitScene, blitCamera);
    },
    drawCalls() {
      return renderer.info.render.calls;
    },
    dispose() {
      window.removeEventListener('resize', resize);
      target.dispose();
      blitMaterial.dispose();
      blitGeometry.dispose();
      renderer.dispose();
    },
  };
}
