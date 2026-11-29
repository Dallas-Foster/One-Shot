// Plays one dry run in the canvas: wires the fixed loop, input, sim session and renderers.
// The client only sends inputs and draws getView(); canReach is read for the cursor colour.
import * as THREE from 'three';
import { Gadget, SUB, canReach, toTile, type Building } from '@one-job/sim';
import { createDryRun, isOver, tickDryRun, type DryRunOpts } from '../game/dry-run';
import { createInput } from '../game/input';
import { startLoop } from '../game/loop';
import { createActors } from '../render/cubes';
import { SLAB_H, createLevel, floorY } from '../render/level';
import { createMarkers } from '../render/markers';
import { createScene } from '../render/scene';
import { createDebugHud } from '../ui/debug-hud';
import { createFpsMeter } from '../ui/fps';

export type GameElements = {
  canvas: HTMLCanvasElement;
  hud: HTMLElement;
  overlay: HTMLElement;
  fps: HTMLElement | null; // null hides the FPS meter (production builds)
};

/** Ground hit point to the tile it falls on. */
export function groundTile(p: { x: number; z: number }): { x: number; y: number } {
  return { x: Math.floor(p.x), y: Math.floor(p.z) };
}

/** Start a dry run of building b. Returns a function that stops it and frees GPU resources. */
export function startDryRunApp(el: GameElements, b: Building, opts: DryRunOpts): () => void {
  const scene = createScene(el.canvas);
  const level = createLevel(b);
  const actors = createActors();
  const markers = createMarkers(b);
  scene.scene.add(level.object, actors.object, markers.object);
  const hud = createDebugHud(el.hud, el.overlay, b);
  const fps = el.fps === null ? null : createFpsMeter(el.fps);

  let run = createDryRun(b, opts);
  let paused = false;
  let snap = true; // jump the camera to the player on the first frame of a run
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
      tickDryRun(run, input.sample());
    },
    render(alpha, dtMs) {
      const view = run.cur;
      const floor = view.player.floor;
      const pose = actors.update(run.prev, view, alpha);
      level.update(view, { x: toTile(view.player.x), y: toTile(view.player.y) });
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
      markers.update(view, { tile, reach });
      hud.update(view, { gadget: input.gadget, sneak: input.sneak }, paused);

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
    actors.dispose();
    markers.dispose();
    scene.dispose();
  };
}
