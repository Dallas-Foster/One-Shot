// Plays one run in the canvas: wires the fixed loop, input, the runner's sim session, renderers,
// the pause menu (practice only) and (rookie) the coach. The client only sends inputs and draws
// getView(); canReach is read for the cursor colour. When the run ends it reports the result.
// Ranked runs have no pause menu: the sim stops while the tab is hidden and resumes when visible.
// The sim also stops while an ad is on screen (belt and braces: placements never allow one).
import * as THREE from 'three';
import { Gadget, SUB, canReach, toTile, type Building, type SimEvent } from '@one-job/sim';
import type { AudioEngine } from '../audio/audio';
import { createRunSound } from '../audio/run-sound';
import { isOver } from '../game/dry-run';
import type { Runner } from '../game/runner';
import { resultOf, type RunResult } from '../game/result';
import { guideHint } from '../game/rookie-guide';
import { createInput } from '../game/input';
import { DEFAULT_KEYS, type KeyBindings } from '../game/keys';
import { startLoop } from '../game/loop';
import { createActors } from '../render/actors';
import type { GameAssets } from '../render/assets';
import { createDecor } from '../render/decor';
import { floorInfoCache } from '../render/floor-info';
import { createFx, type CameraConeMode } from '../render/fx';
import { SLAB_H, createLevel, floorY } from '../render/level';
import { createCursor } from '../render/markers';
import { createProps } from '../render/props';
import { createScene } from '../render/scene';
import { createFpsMeter } from '../ui/fps';
import { createHud } from '../ui/hud';
import { NoiseMeter, hudModel } from '../ui/hud-model';
import { createOverlay } from '../ui/overlay';
import { createCoach, createPauseMenu } from '../ui/screens/pause';

export type GameElements = {
  canvas: HTMLCanvasElement;
  hud: HTMLElement;
  overlay: HTMLElement;
  fps: HTMLElement | null; // null hides the FPS meter (production builds)
};

export type AppOptions = {
  runner: Runner;
  maskId: string; // equipped mask item id
  cameraCones: CameraConeMode; // hint by default; full with Scout Cam
  zoom?: number; // starting zoom level index (default 1)
  guide?: boolean; // rookie job coaching hints
  quitLabel?: string; // pause menu quit button (default "Quit")
  onEnd?(result: RunResult): void; // called END_DELAY_MS after the run ends
  onQuit?(): void; // pause menu quit
  /** True while an ad is on screen: the sim does not advance (none should ever play mid-run). */
  adPaused?(): boolean;
  /** The pause menu opened or closed (the platform's gameplay events follow it). */
  onPauseChange?(paused: boolean): void;
  /** Low-res bloom in the PS2 pass (the settings toggle; default on). */
  bloom?: boolean;
  /** The player's controls (settings; default DEFAULT_KEYS). */
  keys?: KeyBindings;
  /** Sound for the run's events, loops and getaway music (none in tests). */
  audio?: AudioEngine;
};

/** How long the end-of-run moment stays on screen before the Results screen. */
export const END_DELAY_MS = 1600;

/** Ground hit point to the tile it falls on. */
export function groundTile(p: { x: number; z: number }): { x: number; y: number } {
  return { x: Math.floor(p.x), y: Math.floor(p.z) };
}

/** Start a practice run of building b. Returns a function that stops it and frees GPU resources. */
export function startRunApp(
  el: GameElements,
  b: Building,
  assets: GameAssets,
  opts: AppOptions,
): () => void {
  const scene = createScene(el.canvas, {
    bloom: opts.bloom !== false,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  scene.zoom((opts.zoom ?? 1) - 1);
  const props = createProps(b, assets);
  const floorInfo = floorInfoCache(b);
  const level = createLevel(b, { textures: assets.textures, hidden: props.hiddenTiles, floorInfo });
  const decor = createDecor(b, assets, floorInfo);
  const actors = createActors(assets, { maskId: opts.maskId });
  const fx = createFx(b, scene.lights, { cameraCones: opts.cameraCones });
  const cursor = createCursor();
  scene.scene.add(
    level.object,
    decor.object,
    props.object,
    actors.object,
    fx.object,
    cursor.object,
  );
  const hud = createHud(el.hud);
  const overlay = createOverlay(el.overlay);
  const runner = opts.runner;
  el.hud.dataset.mode = runner.mode;
  const layer = el.canvas.parentElement ?? document.body;
  const coach = opts.guide === true ? createCoach(layer) : null;
  const noise = new NoiseMeter();
  const fps = el.fps === null ? null : createFpsMeter(el.fps);
  const sound = opts.audio === undefined ? null : createRunSound(opts.audio, b);

  let run = runner.run;
  let paused = false;
  let snap = true; // jump the camera to the player on the first frame of a run
  let events: SimEvent[] = [];
  let guideIndex = 0;
  let gadget: number | null = null; // last selected gadget, for the select blip
  let endTimer: ReturnType<typeof setTimeout> | null = null;
  const focus = new THREE.Vector3();

  const setPaused = (on: boolean): void => {
    const was = paused;
    paused = on && runner.canPause;
    menu.show(paused);
    sound?.setPaused(paused);
    if (paused !== was) opts.onPauseChange?.(paused);
  };
  const restart = (): void => {
    if (!runner.canPause) return;
    if (endTimer !== null) clearTimeout(endTimer);
    endTimer = null;
    runner.restart();
    run = runner.run;
    guideIndex = 0;
    setPaused(false);
    snap = true;
  };
  const menu = createPauseMenu(layer, opts.quitLabel ?? 'Quit', {
    resume: () => setPaused(false),
    restart,
    quit: () => opts.onQuit?.(),
  });

  const keys = opts.keys ?? DEFAULT_KEYS;
  const input = createInput(
    el.canvas,
    {
      onPause() {
        if (!isOver(run)) setPaused(!paused);
      },
      onRestart() {
        if (paused) restart();
      },
      onZoom(step) {
        scene.zoom(step);
      },
    },
    () => keys,
  );

  const loop = startLoop({
    // A ranked run cannot pause, but the sim does not run while the tab is hidden.
    isPaused: () => paused || opts.adPaused?.() === true || (!runner.canPause && document.hidden),
    tick() {
      events.push(...runner.tick(input.sample()));
    },
    render(alpha, dtMs) {
      const view = run.cur;
      const floor = view.player.floor;
      fx.onEvents(events, view);
      noise.onEvents(events, view);
      sound?.frame(events, view);
      events = [];
      if (input.gadget !== gadget) {
        if (gadget !== null) opts.audio?.play({ name: 'gadget-select', gain: 0.5, pan: 0 });
        gadget = input.gadget;
      }
      noise.tick(dtMs);

      const playerTile = { x: toTile(view.player.x), y: toTile(view.player.y) };
      const pose = actors.update(run.prev, view, alpha, paused ? 0 : dtMs);
      level.update(view, playerTile);
      decor.update(floor, playerTile);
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
      const model = hudModel(
        view,
        b,
        { gadget: input.gadget, sneak: input.sneak, noise: noise.level, keys },
        run.prev,
        alpha,
      );
      input.atLock = model.vault !== null && model.vault.state !== 'drilling';
      hud.update(model);
      overlay.update(view);
      if (coach !== null) {
        const hint = guideHint(guideIndex, view, b, run.opts.entry, keys);
        guideIndex = hint.index;
        coach.update(hint);
      }
      if (isOver(run) && endTimer === null && opts.onEnd !== undefined) {
        const result = resultOf(run);
        const onEnd = opts.onEnd;
        if (result !== null) endTimer = setTimeout(() => onEnd(result), END_DELAY_MS);
      }

      scene.render();
      fps?.frame(dtMs, scene.drawCalls());
    },
  });

  // Dry runs pause when the tab is hidden; coming back never replays the hidden time.
  const onVisibility = (): void => {
    if (document.hidden) {
      if (!isOver(run)) setPaused(true);
    } else {
      loop.resetClock();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    if (endTimer !== null) clearTimeout(endTimer);
    loop.stop();
    sound?.stop();
    menu.dispose();
    coach?.dispose();
    document.removeEventListener('visibilitychange', onVisibility);
    input.dispose();
    level.dispose();
    decor.dispose();
    props.dispose();
    actors.dispose();
    fx.dispose();
    cursor.dispose();
    hud.dispose();
    scene.dispose();
  };
}
