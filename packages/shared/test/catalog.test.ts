import { describe, expect, it } from 'vitest';
import {
  CATALOG,
  CATALOG_MASK_IDS,
  DEFAULT_MASK,
  FOUNDER_PACK,
  MIN_PRICE_CENTS,
  catalogItem,
  formatPrice,
  grantsOf,
  onSale,
} from '../src/catalog';
import { CatalogResponse, EquipRequest } from '../src/schemas';

describe('catalog (docs/spec-money.md "Catalog at launch")', () => {
  it('has unique ids', () => {
    const ids = CATALOG.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has the launch line-up: 1 default, 4 Loot, 5 premium, 3 rare, a pack of 3 founder masks', () => {
    const count = (tier: string) => CATALOG.filter((i) => i.tier === tier && i.kind === 'mask');
    expect(count('default').map((i) => i.id)).toEqual([DEFAULT_MASK]);
    expect(count('loot')).toHaveLength(4);
    expect(count('premium')).toHaveLength(5);
    expect(count('rare')).toHaveLength(3);
    expect(count('founder')).toHaveLength(3);
    const pack = catalogItem(FOUNDER_PACK);
    expect(pack?.kind).toBe('pack');
    expect(pack?.priceCents).toBe(999);
    expect([...(pack?.contents ?? [])].sort()).toEqual(
      count('founder')
        .map((i) => i.id)
        .sort(),
    );
  });

  it('prices everything per the spec', () => {
    for (const item of CATALOG) {
      if (item.tier === 'loot') {
        expect(item.lootCost).toBeGreaterThanOrEqual(1_500);
        expect(item.lootCost).toBeLessThanOrEqual(3_000);
        expect(item.priceCents).toBeNull();
      }
      if (item.tier === 'premium') expect(item.priceCents).toBe(299);
      if (item.tier === 'rare') expect(item.priceCents).toBe(499);
      if (item.priceCents !== null) expect(item.priceCents).toBeGreaterThanOrEqual(MIN_PRICE_CENTS);
      // Loot can never be bought with money, and nothing is both.
      expect(item.priceCents !== null && item.lootCost !== null).toBe(false);
    }
    // The default and the founder masks are not sold on their own.
    for (const id of [DEFAULT_MASK, 'blueprint', 'safecracker', 'vault-dial']) {
      expect(catalogItem(id)?.priceCents).toBeNull();
      expect(catalogItem(id)?.lootCost).toBeNull();
    }
  });

  it('pack contents are masks in the catalog', () => {
    for (const item of CATALOG.filter((i) => i.kind === 'pack')) {
      for (const id of grantsOf(item)) expect(catalogItem(id)?.kind).toBe('mask');
    }
    const hockey = catalogItem('hockey');
    expect(hockey && grantsOf(hockey)).toEqual(['hockey']);
  });

  it('sells the Founder Pack only in weeks 1–8', () => {
    const pack = catalogItem(FOUNDER_PACK);
    if (pack === undefined) throw new Error('no pack');
    expect(onSale(pack, 1)).toBe(true);
    expect(onSale(pack, 8)).toBe(true);
    expect(onSale(pack, 9)).toBe(false);
    expect(onSale(pack, null)).toBe(false);
    const tiger = catalogItem('tiger');
    expect(tiger && onSale(tiger, 99)).toBe(true);
  });

  it('lists mask ids in catalog order', () => {
    expect(CATALOG_MASK_IDS[0]).toBe(DEFAULT_MASK);
    expect(CATALOG_MASK_IDS).toHaveLength(16);
  });

  it('formats prices', () => {
    expect(formatPrice(299)).toBe('$2.99');
    expect(formatPrice(999)).toBe('$9.99');
    expect(formatPrice(1005)).toBe('$10.05');
  });

  it('schemas accept the shapes the server sends', () => {
    expect(
      CatalogResponse.safeParse({
        currency: 'usd',
        items: [
          {
            id: 'hockey',
            kind: 'mask',
            name: 'Hockey',
            tier: 'loot',
            priceCents: null,
            lootCost: 1500,
            contents: [],
            onSale: true,
          },
        ],
      }).success,
    ).toBe(true);
    expect(EquipRequest.safeParse({ slot: 'mask', itemId: null }).success).toBe(true);
    expect(EquipRequest.safeParse({ slot: 'hat', itemId: 'x' }).success).toBe(false);
  });
});
