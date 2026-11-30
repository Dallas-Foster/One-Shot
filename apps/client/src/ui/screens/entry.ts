// Entry select before a dry run: the building's entry points; any on a locked floor are disabled.
import type { Building } from '@one-job/sim';
import { floorName } from '../hud-model';
import { button, chrome, h, mount } from './dom';

export type EntryLine = { index: number; name: string; floor: string; locked: boolean };
export type EntryModel = { building: string; entries: EntryLine[] };

export function entryModel(b: Building, unlockedFloors: number): EntryModel {
  return {
    building: b.name,
    entries: b.entries.map((e, index) => ({
      index,
      name: e.name,
      floor: floorName(b, e.floor),
      locked: e.floor >= unlockedFloors,
    })),
  };
}

export type EntryActions = { pick(entry: number): void; back(): void };

export function renderEntry(root: HTMLElement, m: EntryModel, on: EntryActions): void {
  mount(
    root,
    'entry',
    h('p', 'eyebrow', `Dry run · ${m.building}`),
    chrome('h2', 'Choose your way in'),
    h(
      'nav',
      'menu entries',
      ...m.entries.map((e, i) =>
        button(`${i + 1}. ${e.name}`, () => on.pick(e.index), {
          primary: i === 0,
          disabled: e.locked,
          note: e.locked ? `${e.floor} · locked` : e.floor,
        }),
      ),
      button('Back', on.back),
    ),
  );
}
