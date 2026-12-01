// Stripe without the SDK (as with Resend in T14): Checkout Sessions over the REST API with fetch,
// and webhook signatures checked with node:crypto exactly as Stripe documents them
// (https://docs.stripe.com/webhooks#verify-manually): the Stripe-Signature header carries
// `t=<unix seconds>` and one or more `v1=<hex HMAC-SHA256 of "<t>.<raw body>">`.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError } from '../http';

export const STRIPE_API = 'https://api.stripe.com/v1';
/** Stripe's default: refuse events signed more than 5 minutes from our clock (replays). */
export const SIGNATURE_TOLERANCE_S = 300;

export type CheckoutParams = {
  itemId: string;
  name: string;
  amountCents: number;
  currency: string;
  userId: string;
  successUrl: string;
  cancelUrl: string;
};

export type StripeApi = {
  /** Creates a Checkout Session (mode payment); returns its id and hosted page URL. */
  createCheckoutSession(p: CheckoutParams): Promise<{ id: string; url: string }>;
};

/**
 * Stripe's form encoding for the session parameters we use. With automatic tax, Stripe Tax adds
 * sales tax / VAT for the buyer's location, included in the listed price (tax_behavior inclusive).
 */
export function checkoutForm(p: CheckoutParams, automaticTax = false): URLSearchParams {
  const form = new URLSearchParams({
    mode: 'payment',
    client_reference_id: p.userId,
    success_url: p.successUrl,
    cancel_url: p.cancelUrl,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': p.currency,
    'line_items[0][price_data][unit_amount]': String(p.amountCents),
    'line_items[0][price_data][product_data][name]': p.name,
    'metadata[item_id]': p.itemId,
    'metadata[user_id]': p.userId,
  });
  if (automaticTax) {
    form.set('automatic_tax[enabled]', 'true');
    form.set('line_items[0][price_data][tax_behavior]', 'inclusive');
  }
  return form;
}

export function createStripe(
  secretKey: string | undefined,
  fetchFn: typeof fetch,
  options: { automaticTax?: boolean } = {},
): StripeApi {
  return {
    async createCheckoutSession(p) {
      if (secretKey === undefined) {
        throw new HttpError(503, 'not_configured', 'payments are not set up on this server');
      }
      let res: Response;
      try {
        res = await fetchFn(`${STRIPE_API}/checkout/sessions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${secretKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: checkoutForm(p, options.automaticTax === true).toString(),
          signal: AbortSignal.timeout(15_000),
        });
      } catch {
        throw new HttpError(502, 'upstream_unavailable', 'could not reach the payment provider');
      }
      const body = (await res.json().catch(() => null)) as { id?: unknown; url?: unknown } | null;
      if (!res.ok || typeof body?.id !== 'string' || typeof body.url !== 'string') {
        throw new HttpError(502, 'upstream_unavailable', `payment provider answered ${res.status}`);
      }
      return { id: body.id, url: body.url };
    },
  };
}

/** The `Stripe-Signature` header for `payload` (tests and local tooling sign events with it). */
export function signStripePayload(payload: string, secret: string, timestamp: number): string {
  const v1 = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  return `t=${timestamp},v1=${v1}`;
}

/** True when `header` is a valid signature of `payload` made within the tolerance of `nowS`. */
export function verifyStripeSignature(
  payload: string,
  header: string | undefined,
  secret: string,
  nowS: number,
  toleranceS = SIGNATURE_TOLERANCE_S,
): boolean {
  if (header === undefined) return false;
  let t = NaN;
  const sigs: string[] = [];
  for (const part of header.split(',')) {
    const [k, v] = part.split('=', 2).map((x) => x.trim());
    if (k === 't' && v !== undefined) t = Number(v);
    if (k === 'v1' && v !== undefined && /^[0-9a-f]{64}$/.test(v)) sigs.push(v);
  }
  if (!Number.isInteger(t) || Math.abs(nowS - t) > toleranceS || sigs.length === 0) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${payload}`).digest();
  return sigs.some((s) => timingSafeEqual(Buffer.from(s, 'hex'), expected));
}
