// Title screen: logo, Play, Shop, Profile; this week's #1 take and how many thieves have taken
// their ranked shot.
import type { WeekInfo } from '../../app/week-data';
import { formatScore } from '../format';
import { legalFooter } from '../legal';
import { button, chrome, h, mount } from './dom';

export type TitleModel = { top: string; crews: string };

/** week is null while GET /week/current is still loading. */
export function titleModel(w: WeekInfo | null): TitleModel {
  if (w === null) return { top: '', crews: '' };
  if (!w.online) return { top: w.note ?? '', crews: '' };
  const crews = w.crews ?? 0;
  return {
    top: w.topTake === null ? 'No take yet this week' : `This week's #1: ${formatScore(w.topTake)}`,
    crews: `${crews.toLocaleString('en-US')} ${crews === 1 ? 'thief has' : 'thieves have'} gone in`,
  };
}

export type TitleActions = { play(): void; shop(): void; profile(): void };

export function renderTitle(root: HTMLElement, m: TitleModel, on: TitleActions): void {
  mount(
    root,
    'title',
    chrome('h1', 'ONE JOB', 'logo'),
    h('p', 'tagline', 'Practice all week. One ranked shot.'),
    h(
      'nav',
      'menu',
      button('Play', on.play, { primary: true }),
      button('Shop', on.shop),
      button('Profile', on.profile),
    ),
    h('p', 'ticker', h('b', '', m.top), m.crews === '' ? '' : ' · ', m.crews),
    legalFooter('title'),
  );
}
