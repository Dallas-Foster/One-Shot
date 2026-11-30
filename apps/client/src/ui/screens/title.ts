// Title screen: logo, Play, Shop, Profile; this week's #1 take and how many crews have gone in.
import type { WeekData } from '../../app/mock-week';
import { formatMoney } from '../format';
import { button, chrome, h, mount } from './dom';

export type TitleModel = { top: string; crews: string };

export function titleModel(w: WeekData): TitleModel {
  return {
    top: `This week's #1: ${formatMoney(w.topTake)}`,
    crews: `${w.crews.toLocaleString('en-US')} crews have gone in`,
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
    h('p', 'ticker', h('b', '', m.top), ' · ', m.crews),
  );
}
