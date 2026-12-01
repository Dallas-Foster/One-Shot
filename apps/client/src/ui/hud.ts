// The HUD overlay: plain HTML/CSS over the canvas (CLAUDE.md stack), drawn from hudModel. Elements
// are built once; each frame only changed text and widths are written.
import type { HudModel } from './hud-model';
import { createLockRing } from './lock-ring';

type El = HTMLElement;

function el(tag: string, cls: string, parent?: El, text?: string): El {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

/** Writes only when the value changed. */
class Cache {
  private seen = new Map<El, string>();
  text(e: El, v: string): void {
    if (this.seen.get(e) !== `t:${v}`) {
      e.textContent = v;
      this.seen.set(e, `t:${v}`);
    }
  }
  attr(e: El, name: string, v: string): void {
    const key = `a:${name}:${v}`;
    if (this.seen.get(e) !== key) {
      e.setAttribute(name, v);
      this.seen.set(e, key);
    }
  }
  width(e: El, pct: number): void {
    const v = `${Math.round(pct * 10) / 10}%`;
    if (this.seen.get(e) !== `w:${v}`) {
      e.style.width = v;
      this.seen.set(e, `w:${v}`);
    }
  }
  show(e: El, on: boolean): void {
    if (e.hidden === on) e.hidden = !on;
  }
}

export const NOISE_BARS = 5;

/** HUD scale: whole CSS pixels per HUD pixel, so the pixel fonts stay crisp (720p → 2, 1080p → 3). */
export function hudScale(canvasHeight: number): number {
  return Math.max(1, Math.round(canvasHeight / 420));
}

export type Hud = { update(m: HudModel): void; dispose(): void };

export function createHud(root: El): Hud {
  root.replaceChildren();
  root.classList.add('hud');
  const c = new Cache();

  const tl = el('div', 'hud-tl', root);
  const floor = el('div', 'hud-floor', tl);
  const heat = el('div', 'hud-heat', tl);
  el('span', 'hud-label', heat, 'HEAT');
  const heatBar = el('div', 'hud-bar', heat);
  const heatFill = el('i', '', heatBar);
  const heatVal = el('span', 'hud-num', heat);
  const clean = el('div', 'hud-clean', tl, 'CLEAN');

  const tc = el('div', 'hud-tc', root);
  const police = el('div', 'hud-police', tc);
  el('span', 'hud-label', police, 'POLICE');
  const clock = el('span', 'hud-clock', police);

  const tr = el('div', 'hud-tr', root);
  const bags = el('div', 'hud-bags', tr);
  const bagCount = el('span', 'hud-label', bags);
  const value = el('span', 'hud-money', bags);
  const keys = el('div', 'hud-keys', tr);
  const keyRed = el('i', 'hud-key red', keys);
  const keyBlue = el('i', 'hud-key blue', keys);

  const bl = el('div', 'hud-bl', root);
  const noise = el('div', 'hud-noise', bl);
  el('span', 'hud-label', noise, 'NOISE');
  const meter = el('div', 'hud-meter', noise);
  const bars = Array.from({ length: NOISE_BARS }, () => el('i', '', meter));
  const move = el('div', 'hud-move', bl, 'SNEAK');

  const bc = el('div', 'hud-bc', root);
  const prompt = el('div', 'hud-prompt', bc);
  const promptLabel = el('span', 'hud-label', prompt);
  const promptFill = el('i', '', el('div', 'hud-bar', prompt));
  const notice = el('div', 'hud-notice', bc);
  const vault = el('div', 'hud-vault', bc);
  const lock = createLockRing(vault);
  const vaultNote = el('div', 'hud-note', vault);
  const slotsRow = el('div', 'hud-gadgets', bc);
  const slots = Array.from({ length: 4 }, () => {
    const s = el('div', 'hud-slot', slotsRow);
    return {
      s,
      key: el('span', 'hud-key-num', s),
      name: el('span', 'hud-slot-name', s),
      charges: el('span', 'hud-charges', s),
    };
  });

  const resize = (): void => {
    const canvas = root.parentElement?.querySelector('canvas');
    const h = canvas?.clientHeight ?? window.innerHeight;
    root.style.setProperty('--k', String(hudScale(h)));
  };
  resize();
  window.addEventListener('resize', resize);

  return {
    update(m) {
      c.text(floor, m.floor);
      c.width(heatFill, m.heatPct);
      c.attr(heat, 'data-level', m.heatLevel);
      c.text(heatVal, String(m.heat));
      c.show(clean, m.clean);
      c.show(police, m.police !== null);
      if (m.police !== null) {
        c.text(clock, m.police.clock);
        c.attr(police, 'data-urgent', String(m.police.urgent));
      }
      c.text(bagCount, m.bags === 1 ? '1 BAG' : `${m.bags} BAGS`);
      c.text(value, m.value);
      c.show(keyRed, m.keycards.red);
      c.show(keyBlue, m.keycards.blue);
      const lit = Math.ceil(m.noise * NOISE_BARS);
      bars.forEach((b, i) => c.attr(b, 'data-on', String(i < lit)));
      c.show(move, m.sneak);
      c.show(prompt, m.prompt !== null);
      if (m.prompt !== null) {
        c.text(promptLabel, m.prompt.label);
        c.width(promptFill, m.prompt.progress * 100);
      }
      c.show(notice, m.notice !== null);
      if (m.notice !== null) {
        c.text(notice, m.notice);
        c.attr(notice, 'data-color', m.notice.startsWith('RED') ? 'red' : 'blue');
      }
      c.show(vault, m.vault !== null);
      if (m.vault !== null) {
        lock.update(m.vault);
        c.attr(vault, 'data-state', m.vault.state);
        const note =
          m.vault.state === 'drilling'
            ? `DRILLING ${m.vault.drill ?? ''}`
            : m.vault.state === 'locked'
              ? 'MISSED: LOCK JAMMED'
              : m.vault.hint;
        c.text(vaultNote, note);
      }
      m.gadgets.forEach((g, i) => {
        const s = slots[i];
        if (s === undefined) return;
        c.text(s.key, g.key);
        c.text(s.name, g.name.toUpperCase());
        c.text(s.charges, `×${g.charges}`);
        c.attr(s.s, 'data-selected', String(g.selected));
        c.attr(s.s, 'data-empty', String(g.charges === 0));
      });
    },
    dispose() {
      window.removeEventListener('resize', resize);
      root.replaceChildren();
    },
  };
}
