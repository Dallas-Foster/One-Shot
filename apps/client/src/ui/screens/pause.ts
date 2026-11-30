// Pause menu for practice runs (Esc). Ranked runs have no pause menu (docs/spec-client.md).
import type { GuideHint } from '../../game/rookie-guide';
import { button, chrome, h } from './dom';

export type PauseActions = { resume(): void; restart(): void; quit(): void };

export type PauseMenu = { show(on: boolean): void; dispose(): void };

export function createPauseMenu(
  parent: HTMLElement,
  quitLabel: string,
  on: PauseActions,
): PauseMenu {
  const resume = button('Resume', on.resume, { primary: true, note: 'Esc' });
  const panel = h(
    'div',
    'run-menu',
    h(
      'section',
      'screen screen-pause',
      chrome('h2', 'Paused'),
      h(
        'nav',
        'menu',
        resume,
        button('Restart', on.restart, { note: 'R' }),
        button(quitLabel, on.quit),
      ),
    ),
  );
  panel.hidden = true;
  parent.append(panel);
  return {
    show(on) {
      if (panel.hidden !== on) return;
      panel.hidden = !on;
      if (on) resume.focus({ preventScroll: true });
      else resume.blur();
    },
    dispose() {
      panel.remove();
    },
  };
}

export type Coach = { update(h: GuideHint): void; dispose(): void };

/** The rookie job's hint panel, top centre under the police clock. */
export function createCoach(parent: HTMLElement): Coach {
  const step = h('span', 'coach-step');
  const text = h('span', 'coach-text');
  const warn = h('span', 'coach-warn');
  const panel = h('div', 'coach', step, text, warn);
  parent.append(panel);
  let last = '';
  return {
    update(g) {
      const key = `${g.index}|${g.warn ?? ''}`;
      if (key === last) return;
      last = key;
      step.textContent = `${g.index + 1}/${g.total}`;
      text.textContent = g.text;
      warn.textContent = g.warn ?? '';
      warn.hidden = g.warn === null;
      panel.dataset.step = g.step;
    },
    dispose() {
      panel.remove();
    },
  };
}
