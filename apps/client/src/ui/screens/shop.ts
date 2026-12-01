// Shop (docs/spec-client.md): masks grid with price or Loot cost and owned/equipped state, the
// preview on a rotating character, the Founder Pack banner, the Loot balance and (CrazyGames build
// only, when the ad director allows it) the +100 Loot rewarded button.
// shopModel() is pure; renderShop() draws it and hands the preview canvas a place to live.
import {
  DEFAULT_MASK,
  FOUNDER_PACK,
  formatPrice,
  type CatalogResponse,
  type MeResponse,
  type ShopItem,
} from '@one-job/shared';
import { button, chrome, h, mount } from './dom';
import { purchaseNote } from '../legal';

export type LootBonus = 'none' | 'offer' | 'watching' | 'failed' | 'claimed' | 'limit';

export type ShopView = {
  catalog: CatalogResponse | null;
  me: MeResponse | null;
  canBuyWithMoney: boolean;
  /** Mask on the turntable. */
  selected: string;
  /** An item whose purchase or equip is in flight. */
  busy: string | null;
  status: string;
  error: boolean;
  lootBonus: LootBonus;
};

export type CardAction =
  | { kind: 'equip' }
  | { kind: 'loot'; cost: number }
  | { kind: 'money'; cents: number }
  | { kind: 'signIn' }
  | { kind: 'none' };

export type ShopCard = {
  id: string;
  name: string;
  tier: ShopItem['tier'];
  /** "Owned", "Equipped", "1,500 Loot", "$2.99", "Founder Pack". */
  price: string;
  owned: boolean;
  equipped: boolean;
  selected: boolean;
  action: CardAction;
  label: string;
  disabled: boolean;
  note: string;
};

export type FounderBanner = {
  price: string;
  masks: string;
  owned: boolean;
  label: string;
  action: CardAction;
  disabled: boolean;
};

export type ShopModel = {
  loot: string;
  cards: ShopCard[];
  founder: FounderBanner | null;
  previewName: string;
  status: string;
  error: boolean;
  lootBonus: LootBonus;
  loading: boolean;
};

const fmt = (n: number): string => n.toLocaleString('en-US');

export function ownedSet(me: MeResponse | null): Set<string> {
  return new Set([DEFAULT_MASK, ...(me?.inventory.map((i) => i.itemId) ?? [])]);
}

export function equippedMask(me: MeResponse | null): string {
  return me?.equipped.mask ?? DEFAULT_MASK;
}

function cardFor(item: ShopItem, v: ShopView, owned: Set<string>): ShopCard {
  const isOwned = owned.has(item.id);
  const equipped = isOwned && equippedMask(v.me) === item.id;
  const member = v.me !== null && v.me.kind !== 'guest';
  const loot = v.me?.loot ?? 0;
  const base = {
    id: item.id,
    name: item.name,
    tier: item.tier,
    owned: isOwned,
    equipped,
    selected: v.selected === item.id,
  };
  const busy = v.busy !== null;
  const card = (
    price: string,
    action: CardAction,
    label: string,
    disabled: boolean,
    note = '',
  ): ShopCard => ({ ...base, price, action, label, disabled: disabled || busy, note });

  if (equipped) return card('Equipped', { kind: 'none' }, '', true);
  if (isOwned) return card('Owned', { kind: 'equip' }, 'Wear', v.me === null);
  if (item.tier === 'founder') return card('Founder Pack', { kind: 'none' }, 'Pack only', true);
  if (item.lootCost !== null) {
    const price = `${fmt(item.lootCost)} Loot`;
    if (!item.onSale) return card(price, { kind: 'none' }, 'Not sold now', true);
    if (!member) return card(price, { kind: 'signIn' }, 'Sign in', v.me === null);
    const short = item.lootCost - loot;
    return card(
      price,
      { kind: 'loot', cost: item.lootCost },
      'Buy',
      short > 0,
      short > 0 ? `${fmt(short)} more Loot` : '',
    );
  }
  if (item.priceCents !== null) {
    const price = formatPrice(item.priceCents);
    if (!item.onSale) return card(price, { kind: 'none' }, 'Not sold now', true);
    if (!v.canBuyWithMoney) return card(price, { kind: 'none' }, 'On our site', true);
    if (!member) return card(price, { kind: 'signIn' }, 'Sign in', v.me === null);
    return card(price, { kind: 'money', cents: item.priceCents }, 'Buy', false);
  }
  return card('', { kind: 'none' }, '', true);
}

function founderFor(v: ShopView, owned: Set<string>): FounderBanner | null {
  const pack = v.catalog?.items.find((i) => i.id === FOUNDER_PACK);
  if (pack === undefined || pack.priceCents === null) return null;
  const isOwned = owned.has(pack.id) || pack.contents.every((id) => owned.has(id));
  if (!pack.onSale && !isOwned) return null; // gone after week 8
  const names = pack.contents.map((id) => v.catalog?.items.find((i) => i.id === id)?.name ?? id);
  const member = v.me !== null && v.me.kind !== 'guest';
  const price = formatPrice(pack.priceCents);
  const banner = (label: string, action: CardAction, disabled: boolean): FounderBanner => ({
    price,
    masks: names.join(', '),
    owned: isOwned,
    label,
    action,
    disabled: disabled || v.busy !== null,
  });
  if (isOwned) return banner('Founder', { kind: 'none' }, true);
  if (!v.canBuyWithMoney) return banner('On our site', { kind: 'none' }, true);
  if (!member) return banner('Sign in to buy', { kind: 'signIn' }, v.me === null);
  return banner(`Buy ${price}`, { kind: 'money', cents: pack.priceCents }, false);
}

export function shopModel(v: ShopView): ShopModel {
  const owned = ownedSet(v.me);
  const masks = v.catalog?.items.filter((i) => i.kind === 'mask') ?? [];
  const selected = masks.find((i) => i.id === v.selected);
  return {
    loot: v.me === null ? 'Offline' : `${fmt(v.me.loot)} Loot`,
    cards: masks.map((i) => cardFor(i, v, owned)),
    founder: founderFor(v, owned),
    previewName: selected?.name ?? '',
    status: v.status,
    error: v.error,
    lootBonus: v.lootBonus,
    loading: v.catalog === null,
  };
}

export function lootBonusLabel(b: LootBonus): string {
  if (b === 'watching') return 'Watching…';
  if (b === 'failed') return 'No ad right now';
  if (b === 'claimed') return '+100 Loot added';
  if (b === 'limit') return 'Come back tomorrow';
  return '+100 Loot';
}

export type ShopActions = {
  select(id: string): void;
  act(id: string, action: CardAction): void;
  lootBonus(): void;
  back(): void;
};

export function renderShop(
  root: HTMLElement,
  m: ShopModel,
  preview: HTMLElement | null,
  on: ShopActions,
): void {
  const cards = m.cards.map((c) => {
    const pick = h(
      'button',
      `mask-card tier-${c.tier}${c.selected ? ' picked' : ''}${c.equipped ? ' equipped' : ''}`,
      h('span', 'mask-swatch', c.name.slice(0, 1)),
      h('span', 'mask-name', c.name),
      h('span', c.owned ? 'mask-price owned' : 'mask-price', c.price),
    );
    pick.type = 'button';
    pick.setAttribute('aria-pressed', String(c.selected));
    pick.addEventListener('click', () => on.select(c.id));
    // Something to do gets a button; a reason it cannot be bought is just a line of text.
    let act: HTMLElement | null = null;
    if (c.action.kind !== 'none') {
      act = button(c.label, () => on.act(c.id, c.action), {
        disabled: c.disabled,
        primary: c.action.kind === 'loot' || c.action.kind === 'money',
        ...(c.note === '' ? {} : { note: c.note }),
      });
      act.classList.add('mask-act');
    } else if (c.label !== '') {
      act = h('p', 'mask-why', c.label);
    }
    return h('li', 'mask-cell', pick, act);
  });

  const f = m.founder;
  const founder =
    f === null
      ? null
      : h(
          'div',
          f.owned ? 'founder-banner owned' : 'founder-banner',
          h('p', 'eyebrow', 'Founder Pack'),
          h('p', '', `3 exclusive masks: ${f.masks}. Plus a Founder badge on the boards.`),
          h('p', 'founder-note', 'Sold only in the first 8 weeks.'),
          button(f.label, () => on.act(FOUNDER_PACK, f.action), {
            primary: !f.disabled,
            disabled: f.disabled,
          }),
        );

  const bonus =
    m.lootBonus === 'none'
      ? null
      : button(lootBonusLabel(m.lootBonus), on.lootBonus, {
          disabled: m.lootBonus !== 'offer',
          ...(m.lootBonus === 'offer' ? { note: 'watch an ad' } : {}),
        });
  bonus?.classList.add('loot-bonus');

  mount(
    root,
    'shop',
    h('header', 'shop-head', chrome('h2', 'Shop'), h('p', 'loot-balance', m.loot), bonus),
    h(
      'div',
      'shop-grid',
      h(
        'div',
        'shop-side',
        h('div', 'shop-preview', preview),
        h('p', 'preview-name', m.previewName),
        founder,
      ),
      m.loading ? h('p', 'loading', 'Loading the shop…') : h('ul', 'mask-grid', ...cards),
    ),
    h('p', m.error ? 'form-status error' : 'form-status', m.status),
    purchaseNote(),
    h('nav', 'menu', button('Back', on.back)),
  );
}
