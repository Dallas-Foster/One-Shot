// Plays one dry run in the canvas: wires the fixed loop, input, sim session and renderers.
// The client only sends inputs and draws getView(); canReach is read for the cursor colour.
import * as THREE from 'three';
import { Gadget, SUB, canReach, toTile, type Building, type SimEvent } from '@one-job/sim';
import { createDryRun, isOver, tickDryRun, type DryRunOpts } from '../game/dry-run';
import { createInput } from '../game/input';
import { startLoop } from '../game/loop';
import { createActors } from '../render/actors';
import type { GameAssets } from '../render/assets';
import { createFx, type CameraConeMode } from '../render/fx';
import { SLAB_H, createLevel, floorY } from '../render/level';
import { createCursor } from '../render/markers';
import { createProps } from '../render/props';
import { createScene } from '../render/scene';
import { createFpsMeter } from '../ui/fps';
import { createHud } from '../ui/hud';
import { NoiseMeter, hudModel } from '../ui/hud-model';
import { createOverlay } from '../ui/overlay';

export type GameElements = {
  canvas: HTMLCanvasElement;
  hud: HTMLElement;
  overlay: HTMLElement;
  fps: HTMLElement | null; // null hides the FPS meter (production builds)
};

export type AppOptions = DryRunOpts & {
  maskId: string; // equipped mask item id
  cameraCones: CameraConeMode; // hint by default; full with Scout Cam
  revealCode: boolean; // dev aid: show the next dial number on the HUD
  zoom?: number; // starting zoom level index (default 1)
};

/** Ground hit point to the tile it falls on. */
export function groundTile(p: { x: number; z: number }): { x: number; y: number } {
  return { x: Math.floor(p.x), y: Math.floor(p.z) };
}

/** Start a dry run of building b. Returns a function that stops it and frees GPU resources. */
export function startDryRunApp(
  el: GameElements,
  b: Building,
  assets: GameAssets,
  opts: AppOptions,
): () => void {
  const scene = createScene(el.canvas);
  scene.zoom((opts.zoom ?? 1) - 1);
  const props = createProps(b, assets);
  const level = createLevel(b, { textures: assets.textures, hidden: props.hiddenTiles });
  const actors = createActors(assets, { maskId: opts.maskId });
  const fx = createFx(b, scene.lights, { cameraCones: opts.cameraCones });
  const cursor = createCursor();
  scene.scene.add(level.object, props.object, actors.object, fx.object, cursor.object);
  const hud = createHud(el.hud);
  const overlay = createOverlay(el.overlay);
  const noise = new NoiseMeter();
  const fps = el.fps === null ? null : createFpsMeter(el.fps);

  let run = createDryRun(b, opts);
  let paused = false;
  let snap = true; // jump the camera to the player on the first frame of a run
  let events: SimEvent[] = [];
  const focus = new THREE.Vector3();

  const input = createInput(el.canvas, {
    onPause() {
      if (!isOver(run)) paused = !paused;
    },
    onRestart() {
      if (!isOver(run) && !paused) return;
      run = createDryRun(b, opts);
      paused = false;
      snap = true;
    },
    onZoom(step) {
      scene.zoom(step);
    },
  });

  const loop = startLoop({
    isPaused: () => paused,
    tick() {
      events.push(...tickDryRun(run, input.sample()));
    },
    render(alpha, dtMs) {
      const view = run.cur;
      const floor = view.player.floor;
      fx.onEvents(events, view);
      noise.onEvents(events, view);
      events = [];
      noise.tick(dtMs);

      const playerTile = { x: toTile(view.player.x), y: toTile(view.player.y) };
      const pose = actors.update(run.prev, view, alpha, paused ? 0 : dtMs);
      level.update(view, playerTile);
      props.update(run.prev, view, alpha, playerTile, dtMs);
      fx.update(run.prev, view, alpha, paused ? 0 : dtMs);
      scene.follow(focus.set(pose.x / SUB, floorY(pose.floor), pose.y / SUB), dtMs, snap);
      snap = false;

      const m = input.mouse;
      const hit = m === null ? null : scene.pick(m.x, m.y, floorY(floor) + SLAB_H);
      const tile = hit === null ? null : groundTile(hit);
      input.cursorTile = tile;
      const reach =
        tile === null || input.gadget === Gadget.None
          ? null
          : canReach(run.state, input.gadget, tile.x, tile.y);
      cursor.update(view, { tile, reach });
      hud.update(
        hudModel(view, b, {
          gadget: input.gadget,
          sneak: input.sneak,
          noise: noise.level,
          revealCode: opts.revealCode,
        }),
      );
      overlay.update(view, paused);

      scene.render();
      fps?.frame(dtMs, scene.drawCalls());
    },
  });

  // Dry runs pause when the tab is hidden; coming back never replays the hidden time.
  const onVisibility = (): void => {
    if (document.hidden) {
      if (!isOver(run)) paused = true;
    } else {
      loop.resetClock();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    loop.stop();
    document.removeEventListener('visibilitychange', onVisibility);
    input.dispose();
    level.dispose();
    props.dispose();
    actors.dispose();
    fx.dispose();
    cursor.dispose();
    hud.dispose();
    scene.dispose();
  };
}
