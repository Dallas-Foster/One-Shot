// POST /webhooks/stripe (docs/spec-money.md "Stripe flow" step 4): verify the signature over the
// raw body, then on a paid Checkout Session record the purchase and grant its items, idempotently
// by session id. A full refund (charge.refunded) takes the items back. Any other verified event is
// acknowledged and ignored. Answers 2xx for everything that will never succeed on retry (unknown
// user or item: logged for a manual look) so Stripe stops resending it, and 5xx only when trying
// again later could help.
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { StripeCharge, StripeCheckoutSession, StripeEvent, catalogItem } from '@one-job/shared';
import { type AppContext, nowSeconds } from '../context';
import { HttpError } from '../http';
import { grantPurchase, revokePurchase, type PaidPurchase } from '../shop/inventory';
import { verifyStripeSignature } from '../shop/stripe';

const GRANTING_EVENTS = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
]);

/** The purchase a session describes; null when it names no user (not one of our sessions). */
function purchaseOf(s: StripeCheckoutSession): PaidPurchase | null {
  const userId = s.client_reference_id ?? s.metadata?.['user_id'] ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return null;
  return {
    provider: 'stripe',
    providerRef: s.id,
    userId,
    itemId: s.metadata?.['item_id'] ?? '',
    amountCents: s.amount_total ?? 0,
    currency: s.currency ?? '',
  };
}

/**
 * A charge does not say what was bought, so ask Stripe which Checkout Session it paid for. If
 * Stripe cannot be reached this throws (5xx) and the event is sent again later.
 */
async function onRefund(
  ctx: AppContext,
  logger: FastifyBaseLogger,
  event: StripeEvent,
): Promise<void> {
  const parsed = StripeCharge.safeParse(event.data.object);
  if (!parsed.success) throw new HttpError(400, 'bad_request', 'not a Charge');
  const charge = parsed.data;
  const log = { event: event.id, charge: charge.id };
  if (!charge.refunded) {
    logger.info(log, 'partial refund: items kept');
    return;
  }
  const paymentIntent = charge.payment_intent ?? null;
  const session =
    paymentIntent === null ? null : await ctx.stripe.findSessionByPayment(paymentIntent);
  if (session === null) {
    logger.warn(log, 'refunded charge has no checkout session: nothing to take back');
    return;
  }
  const purchase = purchaseOf(session);
  const outcome = purchase === null ? 'unknown_user' : await revokePurchase(ctx.db, purchase);
  const details = { ...log, session: session.id, itemId: purchase?.itemId, outcome };
  if (outcome === 'unknown_user' || outcome === 'unknown_item') {
    logger.error({ ...details, userId: purchase?.userId }, 'refund not applied: review');
    ctx.telemetry.error(new Error(`refund not applied: ${outcome}`), details);
  } else {
    logger.info({ ...details, userId: purchase?.userId }, 'refund recorded');
  }
}

export function webhookRoutes(app: FastifyInstance, ctx: AppContext): void {
  // An encapsulated scope, so only this route sees the body as the raw string Stripe signed.
  void app.register(async (scope) => {
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) =>
      done(null, body),
    );

    scope.post(
      '/webhooks/stripe',
      { config: { rateLimit: false } },
      async (req): Promise<{ received: true }> => {
        const secret = ctx.env.STRIPE_WEBHOOK_SECRET;
        if (secret === undefined) throw new HttpError(503, 'not_configured');
        const raw = typeof req.body === 'string' ? req.body : '';
        const header = req.headers['stripe-signature'];
        const sig = Array.isArray(header) ? header[0] : header;
        if (!verifyStripeSignature(raw, sig, secret, nowSeconds(ctx))) {
          throw new HttpError(400, 'invalid_token', 'bad Stripe signature');
        }

        let json: unknown;
        try {
          json = JSON.parse(raw);
        } catch {
          throw new HttpError(400, 'bad_request', 'body is not JSON');
        }
        const event = StripeEvent.safeParse(json);
        if (!event.success) throw new HttpError(400, 'bad_request', 'not a Stripe event');
        if (event.data.type === 'charge.refunded') {
          await onRefund(ctx, req.log, event.data);
          return { received: true };
        }
        if (!GRANTING_EVENTS.has(event.data.type)) return { received: true };

        const parsed = StripeCheckoutSession.safeParse(event.data.data.object);
        if (!parsed.success) throw new HttpError(400, 'bad_request', 'not a Checkout Session');
        const s = parsed.data;
        const log = { event: event.data.id, session: s.id };
        if (s.payment_status !== 'paid') {
          req.log.info({ ...log, status: s.payment_status }, 'checkout not paid yet');
          return { received: true };
        }
        const purchase = purchaseOf(s);
        const userId = purchase?.userId;
        const itemId = s.metadata?.['item_id'] ?? '';
        const item = catalogItem(itemId);
        const amountCents = s.amount_total ?? 0;
        if (item !== undefined && item.priceCents !== amountCents) {
          // Paid is paid: grant it, but flag the difference (a discount code, or a price change).
          req.log.warn({ ...log, itemId, amountCents, price: item.priceCents }, 'amount differs');
        }
        const outcome = purchase === null ? 'unknown_user' : await grantPurchase(ctx.db, purchase);
        if (outcome === 'unknown_user' || outcome === 'unknown_item') {
          req.log.error({ ...log, userId, itemId, outcome }, 'paid checkout not granted: review');
          ctx.telemetry.error(new Error(`paid checkout not granted: ${outcome}`), {
            ...log,
            itemId,
          });
        } else {
          req.log.info({ ...log, userId, itemId, outcome }, 'purchase recorded');
          ctx.telemetry.event('purchase_complete', {
            item_id: itemId,
            amount_cents: amountCents,
            provider: 'stripe',
          });
        }
        return { received: true };
      },
    );
  });
}
