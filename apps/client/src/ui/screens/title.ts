// Title screen: logo, Play, Shop, Profile; this week's #1 take and how many crews have gone in.
import type { WeekInfo } from '../../app/week-data';
import { formatMoney } from '../format';
import { button, chrome, h, mount } from './dom';

export type TitleModel = { top: string; crews: string };

/** week is null while GET /week/current is still loading. */
export function titleModel(w: WeekInfo | null): TitleModel {
  if (w === null) return { top: '', crews: '' };
  if (!w.online) return { top: w.note ?? '', crews: '' };
  const crews = w.crews ?? 0;
  return {
    top: w.topTake === null ? 'No take yet this week' : `This week's #1: ${formatMoney(w.topTake)}`,
    crews: `${crews.toLocaleString('en-US')} ${crews === 1 ? 'crew has' : 'crews have'} gone in`,
  };
}

export type TitleActions = { play(): void; profile(): void };

export function renderTitle(root: HTMLElement, m: TitleModel, on: TitleActions): void {
  mount(
    root,
    'title',
    chrome('h1', 'ONE JOB', 'logo'),
    h('p', 'tagline', 'Practise all week. One ranked shot.'),
    h(
      'nav',
      'menu',
      button('Play', on.play, { primary: true }),
      button('Shop', () => {}, { disabled: true, note: 'soon' }),
      button('Profile', on.profile),
    ),
    h('p', 'ticker', h('b', '', m.top), m.crews === '' ? '' : ' · ', m.crews),
  );
}
