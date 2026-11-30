// The shop catalog at launch (docs/spec-money.md "Catalog at launch", "Loot"). The server copies it
// into the `items` and `pack_items` tables at start-up and is the only one that charges for it;
// the client reads it for names and art. Mask ids match the root nodes of masks.glb
// (tools/assets/models/masks.ts and apps/client/src/render/masks.ts).
//
// All designs are original: no real brands, characters or logos (CLAUDE.md rule 9).

export type CatalogKind = 'mask' | 'outfit' | 'vehicle' | 'pack';
export type CatalogTier = 'default' | 'loot' | 'premium' | 'rare' | 'founder';

export type CatalogItem = {
  /** Slug; masks use the masks.glb node name. */
  readonly id: string;
  readonly kind: CatalogKind;
  readonly name: string;
  readonly tier: CatalogTier;
  /** US cents; null when the item cannot be bought with money. */
  readonly priceCents: number | null;
  /** Null when the item cannot be bought with Loot. */
  readonly lootCost: number | null;
  /** Packs: the items granted. */
  readonly contents?: readonly string[];
  /** On sale only up to this week number (inclusive). */
  readonly lastWeek?: number;
};

/** Stripe Checkout currency for every price below. */
export const CURRENCY = 'usd';
/** Everyone owns it without buying it; an empty mask slot means this. */
export const DEFAULT_MASK = 'balaclava';
export const FOUNDER_PACK = 'founder-pack';
/** The Founder Pack is sold only for the first 8 weeks. */
export const FOUNDER_LAST_WEEK = 8;
/** Nothing under $2.99: Stripe's fixed fee would take over 10% of it. */
export const MIN_PRICE_CENTS = 299;

/** Loot earned (docs/spec-money.md "Loot"). */
export const LOOT = {
  dryRun: 20,
  /** Only the first this-many dry runs each UTC day earn Loot. */
  dryRunsPerDay: 10,
  shot: 300,
  cleanGetaway: 200,
  reward: 100,
  /** Rewarded-ad claims per user per UTC day (POST /rewards/claim). */
  rewardsPerDay: 3,
} as const;

const mask = (
  id: string,
  name: string,
  tier: CatalogTier,
  price: { cents?: number; loot?: number } = {},
): CatalogItem => ({
  id,
  kind: 'mask',
  name,
  tier,
  priceCents: price.cents ?? null,
  lootCost: price.loot ?? null,
});

const FOUNDER_MASKS = ['blueprint', 'safecracker', 'vault-dial'] as const;

export const CATALOG: readonly CatalogItem[] = [
  mask(DEFAULT_MASK, 'Plain Balaclava', 'default'),
  mask('hockey', 'Hockey', 'loot', { loot: 1_500 }),
  mask('paper-bag', 'Paper Bag', 'loot', { loot: 2_000 }),
  mask('clown', 'Clown', 'loot', { loot: 2_500 }),
  mask('welder', 'Welder', 'loot', { loot: 3_000 }),
  mask('chrome-skull', 'Chrome Skull', 'premium', { cents: 299 }),
  mask('tiger', 'Tiger', 'premium', { cents: 299 }),
  mask('astronaut', 'Astronaut', 'premium', { cents: 299 }),
  mask('disco', 'Disco', 'premium', { cents: 299 }),
  mask('ghost', 'Ghost', 'premium', { cents: 299 }),
  mask('gold-bar', 'Gold Bar', 'rare', { cents: 499 }),
  mask('neon-oni', 'Neon Oni', 'rare', { cents: 499 }),
  mask('mirror', 'Mirror', 'rare', { cents: 499 }),
  // Founder Pack only.
  mask('blueprint', 'Blueprint', 'founder'),
  mask('safecracker', 'Safecracker', 'founder'),
  mask('vault-dial', 'Vault Dial', 'founder'),
  {
    id: FOUNDER_PACK,
    kind: 'pack',
    name: 'Founder Pack',
    tier: 'founder',
    priceCents: 999,
    lootCost: null,
    contents: FOUNDER_MASKS,
    lastWeek: FOUNDER_LAST_WEEK,
  },
];

const BY_ID: ReadonlyMap<string, CatalogItem> = new Map(CATALOG.map((i) => [i.id, i]));

export function catalogItem(id: string): CatalogItem | undefined {
  return BY_ID.get(id);
}

/** Every mask id in catalog order (what masks.glb must contain). */
export const CATALOG_MASK_IDS: readonly string[] = CATALOG.filter((i) => i.kind === 'mask').map(
  (i) => i.id,
);

/** Items a purchase of `id` grants: a pack's contents, otherwise the item itself. */
export function grantsOf(item: CatalogItem): readonly string[] {
  return item.contents ?? [item.id];
}

/** Can `item` be sold in week `week` (null = no week running)? Founder items stop after week 8. */
export function onSale(item: CatalogItem, week: number | null): boolean {
  if (item.lastWeek === undefined) return true;
  return week !== null && week <= item.lastWeek;
}

/** "$2.99" from cents. */
export function formatPrice(cents: number): string {
  return `$${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}
