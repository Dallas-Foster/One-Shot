// The audio engine wired to the browser: a real AudioContext, fetch, and the generated files in
// public/assets/audio (pnpm build:assets). startAppAudio adds the app-wide rules.
import type { Ads } from '../platform/ads';
import { createAudio, type AudioEngine } from './audio';

export function createBrowserAudio(): AudioEngine {
  return createAudio({
    makeContext() {
      const Ctor = (window as { AudioContext?: typeof AudioContext }).AudioContext;
      return Ctor === undefined ? null : new Ctor();
    },
    async fetchBytes(url) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    },
    baseUrl: `${import.meta.env.BASE_URL ?? '/'}assets/audio/`,
  });
}

/**
 * The app's engine: master volume from settings, muted while an ad is on screen or the tab is
 * hidden, unlocked by the first pointer or key press (browsers block sound before one), and a
 * click for every enabled menu button in `screen`.
 */
export function startAppAudio(screen: HTMLElement, volume: number, ads: Ads): AudioEngine {
  const audio = createBrowserAudio();
  audio.setVolume(volume);
  audio.preload(['ui-click']);
  ads.onMute((muted) => audio.setMuted('ad', muted));
  const onVisibility = (): void => audio.setMuted('hidden', document.hidden);
  document.addEventListener('visibilitychange', onVisibility);
  onVisibility();
  const unlock = (): void => audio.unlock();
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });
  screen.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (b !== null && !b.disabled) audio.play({ name: 'ui-click', gain: 0.5, pan: 0 });
  });
  return audio;
}
