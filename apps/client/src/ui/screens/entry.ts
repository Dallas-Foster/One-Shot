// Entry select before a dry run: the building's entry points; any on a locked floor are disabled.
// On the CrazyGames build it also offers Scout Cam (the scout_cam rewarded ad: every camera cone
// shows for this one dry run). The ad director decides whether the offer appears.
import type { Building } from '@one-job/sim';
import { floorName } from '../hud-model';
import { button, chrome, h, mount } from './dom';

export type EntryLine = { index: number; name: string; floor: string; locked: boolean };
/**
 * offer: show the button; watching: the ad is up; ready: earned, waiting for this run;
 * failed: no ad came (button hidden, never left clickable with no effect); none: not offered.
 */
export type ScoutCam = 'offer' | 'watching' | 'ready' | 'failed' | 'none';
export type EntryModel = {
  building: string;
  entries: EntryLine[];
  scoutCam: { button: boolean; busy: boolean; status: string } | null;
};

export const SCOUT_CAM_LABEL = 'Watch an ad: see camera cones this run';

export function scoutCamLine(s: ScoutCam): EntryModel['scoutCam'] {
  switch (s) {
    case 'offer':
      return { button: true, busy: false, status: '' };
    case 'watching':
      return { button: true, busy: true, status: '' };
    case 'ready':
      return {
        button: false,
        busy: false,
        status: 'Scout Cam on: every camera cone shows this run',
      };
    case 'failed':
      return { button: false, busy: false, status: 'No ad right now. Scout Cam is not on.' };
    case 'none':
      return null;
  }
}

export function entryModel(
  b: Building,
  unlockedFloors: number,
  scout: ScoutCam = 'none',
): EntryModel {
  return {
    building: b.name,
    scoutCam: scoutCamLine(scout),
    entries: b.entries.map((e, index) => ({
      index,
      name: e.name,
      floor: floorName(b, e.floor),
      locked: e.floor >= unlockedFloors,
    })),
  };
}

export type EntryActions = { pick(entry: number): void; scoutCam(): void; back(): void };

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
    scoutCamArea(m.scoutCam, on),
  );
}

function scoutCamArea(s: EntryModel['scoutCam'], on: EntryActions): HTMLElement | null {
  if (s === null) return null;
  return h(
    'div',
    'scout-cam',
    s.button
      ? button(SCOUT_CAM_LABEL, on.scoutCam, { disabled: s.busy, note: 'Scout Cam · this dry run' })
      : null,
    s.status === '' ? null : h('p', 'form-status', s.status),
  );
}
