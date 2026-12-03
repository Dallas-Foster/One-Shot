// Shop, Loot rewards and equipping (T19; docs/spec-server.md /shop/*, /rewards/claim, /me/equip;
// docs/spec-money.md). Re-exported by schemas.ts. Prices come from catalog.ts; the server is the
// only one that charges.
import { z } from 'zod';

const nat = z.number().int().nonnegative();
const itemId = z.string().min(1).max(64);

export const ItemKind = z.enum(['mask', 'outfit', 'vehicle', 'pack']);
export const ItemTier = z.enum(['default', 'loot', 'premium', 'rare', 'founder']);

export const ShopItem = z.object({
  id: itemId,
  kind: ItemKind,
  name: z.string(),
  tier: ItemTier,
  /** In `currency` cents; null when it cannot be bought with money. */
  priceCents: nat.nullable(),
  lootCost: nat.nullable(),
  /** Packs: the items granted. */
  contents: z.array(itemId),
  /** False when the item exists but is not sold now (the Founder Pack after week 8). */
  onSale: z.boolean(),
});
export type ShopItem = z.infer<typeof ShopItem>;

/** GET /shop/catalog. */
export const CatalogResponse = z.object({
  currency: z.string(),
  items: z.array(ShopItem),
});
export type CatalogResponse = z.infer<typeof CatalogResponse>;

/** POST /shop/buy-with-loot and POST /shop/checkout. */
export const BuyRequest = z.object({ itemId });
export type BuyRequest = z.infer<typeof BuyRequest>;

/** POST /shop/checkout: the Stripe Checkout page to send the player to. */
export const CheckoutResponse = z.object({ url: z.url() });
export type CheckoutResponse = z.infer<typeof CheckoutResponse>;

export const RewardPlacement = z.enum(['loot']);

/** POST /rewards/claim, after a completed rewarded ad. */
export const RewardClaimRequest = z.object({ placement: RewardPlacement });
export type RewardClaimRequest = z.infer<typeof RewardClaimRequest>;

export const RewardClaimResponse = z.object({
  granted: nat,
  loot: nat,
  /** Claims left today (UTC). */
  remaining: nat,
});
export type RewardClaimResponse = z.infer<typeof RewardClaimResponse>;

/** POST /me/equip. null puts the default mask back on. */
export const EquipRequest = z.object({
  slot: z.literal('mask'),
  itemId: itemId.nullable(),
});
export type EquipRequest = z.infer<typeof EquipRequest>;

/**
 * POST /webhooks/stripe: the parts of a Stripe event the server reads. Only
 * `checkout.session.completed` and `checkout.session.async_payment_succeeded` grant anything,
 * and only once `payment_status` is `paid`. `charge.refunded` takes the items back.
 */
export const StripeEvent = z.object({
  id: z.string(),
  type: z.string(),
  data: z.object({ object: z.record(z.string(), z.unknown()) }),
});
export type StripeEvent = z.infer<typeof StripeEvent>;

export const StripeCheckoutSession = z.object({
  id: z.string().min(1).max(255),
  client_reference_id: z.string().nullable().optional(),
  payment_status: z.string(),
  amount_total: nat.nullable().optional(),
  currency: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.string()).nullable().optional(),
});
export type StripeCheckoutSession = z.infer<typeof StripeCheckoutSession>;

/** GET /v1/checkout/sessions?payment_intent=…: the session a payment came from, if any. */
export const StripeSessionList = z.object({ data: z.array(StripeCheckoutSession) });

/** The object of a `charge.refunded` event. */
export const StripeCharge = z.object({
  id: z.string(),
  payment_intent: z.string().nullable().optional(),
  /** True only once the whole amount is refunded; a partial refund leaves it false. */
  refunded: z.boolean(),
});
export type StripeCharge = z.infer<typeof StripeCharge>;
