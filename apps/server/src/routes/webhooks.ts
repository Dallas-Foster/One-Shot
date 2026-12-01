// POST /webhooks/stripe (docs/spec-money.md "Stripe flow" step 4): verify the signature over the
// raw body, then on a paid Checkout Session record the purchase and grant its items, idempotently
// by session id. Any other verified event is acknowledged and ignored. Answers 2xx for everything
// that will never succeed on retry (unknown user or item: logged for a manual look) so Stripe
// stops resending it, and 5xx only when trying again later could help.
import type { FastifyInstance } from 'fastify';
import { StripeCheckoutSession, StripeEvent, catalogItem } from '@one-job/shared';
import { type AppContext, nowSeconds } from '../context';
import { HttpError } from '../http';
import { grantPurchase } from '../shop/inventory';
import { verifyStripeSignature } from '../shop/stripe';

const GRANTING_EVENTS = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
]);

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
        if (!GRANTING_EVENTS.has(event.data.type)) return { received: true };

        const parsed = StripeCheckoutSession.safeParse(event.data.data.object);
        if (!parsed.success) throw new HttpError(400, 'bad_request', 'not a Checkout Session');
        const s = parsed.data;
        const log = { event: event.data.id, session: s.id };
        if (s.payment_status !== 'paid') {
          req.log.info({ ...log, status: s.payment_status }, 'checkout not paid yet');
          return { received: true };
        }
        const userId = s.client_reference_id ?? s.metadata?.['user_id'] ?? '';
        const itemId = s.metadata?.['item_id'] ?? '';
        const item = catalogItem(itemId);
        const amountCents = s.amount_total ?? 0;
        if (item !== undefined && item.priceCents !== amountCents) {
          // Paid is paid: grant it, but flag the difference (a discount code, or a price change).
          req.log.warn({ ...log, itemId, amountCents, price: item.priceCents }, 'amount differs');
        }
        const outcome = /^[0-9a-f-]{36}$/i.test(userId)
          ? await grantPurchase(ctx.db, {
              provider: 'stripe',
              providerRef: s.id,
              userId,
              itemId,
              amountCents,
              currency: s.currency ?? '',
            })
          : 'unknown_user';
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
