// Music per screen group (docs/spec-client.md, Audio): menus share one track, so it carries on
// across title, week, shop and results; the walk-in and runs start the infiltrate track (a run
// moves itself on to getaway: run-sound.ts). Boot is silent.
import type { Screen } from '../app/state';
import type { MusicGroup } from './audio';

export function musicForScreen(name: Screen['name']): MusicGroup | null {
  switch (name) {
    case 'boot':
      return null;
    case 'walkIn':
    case 'resume':
    case 'run':
    case 'ranked':
      return 'infiltrate';
    default:
      return 'menu';
  }
}
