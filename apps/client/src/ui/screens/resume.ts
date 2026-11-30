// Shown on load when the server holds a started, unfinished ranked shot (a crash, a closed tab,
// a reload). The shot was spent at start, so there is no way back: only on. The sim does not run
// until the player presses Resume.
import { formatClock } from '../format';
import { button, chrome, h, mount } from './dom';

export type ResumeModel = { detail: string };

export function resumeModel(lastTick: number): ResumeModel {
  return {
    detail:
      lastTick === 0
        ? 'Your shot started but no moves reached the server. It picks up from the start.'
        : `Your shot picks up at ${formatClock(lastTick)}, the last moment the server saved.`,
  };
}

export function renderResume(root: HTMLElement, m: ResumeModel, on: { resume(): void }): void {
  mount(
    root,
    'resume',
    h('p', 'eyebrow', 'Ranked'),
    chrome('h2', 'Your shot is still on'),
    h('p', 'detail', m.detail),
    h('nav', 'menu', button('Resume', on.resume, { primary: true })),
  );
}
