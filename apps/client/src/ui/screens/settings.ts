// Profile: friends (code, add by code, list; ui/screens/friends.ts), then settings: master
// volume, the bloom toggle, anonymous stats (analytics/) and the controls (ui/screens/controls.ts).
// Masks join with the shop (T19). Settings apply and save at once.
import { clampVolume, type Settings } from '../../app/storage';
import type { KeyBindings } from '../../game/keys';
import { renderControls } from './controls';
import { legalFooter } from '../legal';
import { button, chrome, h, mount } from './dom';

export type SettingsModel = {
  volume: number;
  volumeLabel: string;
  bloom: boolean;
  keys: KeyBindings;
  stats: boolean | null;
};

export function settingsModel(s: Settings): SettingsModel {
  const volume = clampVolume(s.volume);
  return {
    volume,
    volumeLabel: volume === 0 ? 'Muted' : `${volume}%`,
    bloom: s.bloom,
    keys: s.keys,
    stats: s.stats,
  };
}

export type SettingsActions = { change(s: Settings): void; back(): void };

export function renderSettings(
  root: HTMLElement,
  m: SettingsModel,
  on: SettingsActions,
  friends: HTMLElement | null = null,
): void {
  let current: Settings = { volume: m.volume, bloom: m.bloom, keys: m.keys, stats: m.stats };

  const volLabel = h('output', 'setting-value', m.volumeLabel);
  const vol = h('input', 'slider');
  vol.type = 'range';
  vol.min = '0';
  vol.max = '100';
  vol.step = '5';
  vol.value = String(m.volume);
  vol.id = 'set-volume';
  vol.addEventListener('input', () => {
    current = { ...current, volume: clampVolume(Number(vol.value)) };
    volLabel.textContent = settingsModel(current).volumeLabel;
    on.change(current);
  });

  const bloom = h('input', 'toggle');
  bloom.type = 'checkbox';
  bloom.checked = m.bloom;
  bloom.id = 'set-bloom';
  bloom.addEventListener('change', () => {
    current = { ...current, bloom: bloom.checked };
    on.change(current);
  });

  const volRow = h('label', 'setting', h('span', '', 'Volume'), vol, volLabel);
  volRow.htmlFor = vol.id;
  const bloomRow = h(
    'label',
    'setting',
    h('span', '', 'Bloom'),
    bloom,
    h('span', 'setting-value', ''),
  );
  bloomRow.htmlFor = bloom.id;

  const stats = h('input', 'toggle');
  stats.type = 'checkbox';
  stats.checked = m.stats === true;
  stats.id = 'set-stats';
  stats.addEventListener('change', () => {
    current = { ...current, stats: stats.checked };
    on.change(current);
  });
  const statsRow = h(
    'label',
    'setting',
    h('span', '', 'Share anonymous stats'),
    stats,
    h('span', 'setting-value', ''),
  );
  statsRow.htmlFor = stats.id;

  mount(
    root,
    'settings',
    chrome('h2', 'Profile'),
    friends,
    h('h3', '', 'Settings'),
    h('div', 'settings', volRow, bloomRow, statsRow),
    h('h3', '', 'Controls'),
    renderControls(m.keys, (keys) => {
      current = { ...current, keys };
      on.change(current);
    }),
    h('nav', 'menu', button('Back', on.back, { primary: true })),
    legalFooter('profile'),
  );
}
