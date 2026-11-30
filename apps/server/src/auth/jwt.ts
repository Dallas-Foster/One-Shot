// Minimal JWT handling on node:crypto: HS256 for our sessions, RS256 verification for
// CrazyGames user tokens. The algorithm is fixed by the caller, never read from the token,
// so `alg: none` and HS/RS confusion tokens are rejected.
import { createHmac, createPublicKey, timingSafeEqual, verify as rsaVerify } from 'node:crypto';
import { z } from 'zod';
import { UserKind } from '@one-job/shared';

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

const b64url = (data: Buffer | string) => Buffer.from(data).toString('base64url');

function decodeJson(part: string): unknown {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    return undefined;
  }
}

interface Parts {
  header: unknown;
  payload: unknown;
  signingInput: string;
  signature: Buffer;
}

function split(token: string): Parts | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts as [string, string, string];
  return {
    header: decodeJson(h),
    payload: decodeJson(p),
    signingInput: `${h}.${p}`,
    signature: Buffer.from(s, 'base64url'),
  };
}

const Header = z.object({ alg: z.string() });
const Expiring = z.object({ exp: z.number() }).loose();

/** Checks header alg and `exp`; returns the payload or null. */
function checkClaims(parts: Parts, alg: string, nowSeconds: number): unknown {
  const header = Header.safeParse(parts.header);
  if (!header.success || header.data.alg !== alg) return null;
  const claims = Expiring.safeParse(parts.payload);
  if (!claims.success || claims.data.exp <= nowSeconds) return null;
  return parts.payload;
}

export const SessionClaims = z.object({
  sub: z.uuid(),
  kind: UserKind,
  iat: z.number().int(),
  exp: z.number().int(),
});
export type SessionClaims = z.infer<typeof SessionClaims>;

function hmac(input: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(input).digest();
}

export function signSession(
  user: { id: string; kind: UserKind },
  secret: string,
  nowSeconds: number,
): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims: SessionClaims = {
    sub: user.id,
    kind: user.kind,
    iat: nowSeconds,
    exp: nowSeconds + SESSION_TTL_SECONDS,
  };
  const body = `${header}.${b64url(JSON.stringify(claims))}`;
  return `${body}.${b64url(hmac(body, secret))}`;
}

export function verifySession(
  token: string,
  secret: string,
  nowSeconds: number,
): SessionClaims | null {
  const parts = split(token);
  if (parts === null) return null;
  const expected = hmac(parts.signingInput, secret);
  if (parts.signature.length !== expected.length || !timingSafeEqual(parts.signature, expected)) {
    return null;
  }
  const result = SessionClaims.safeParse(checkClaims(parts, 'HS256', nowSeconds));
  return result.success ? result.data : null;
}

/** Verifies an RS256 token against a PEM public key; returns its (unvalidated) payload or null. */
export function verifyRs256(token: string, publicKeyPem: string, nowSeconds: number): unknown {
  const parts = split(token);
  if (parts === null) return null;
  let ok: boolean;
  try {
    const key = createPublicKey(publicKeyPem);
    ok = rsaVerify('RSA-SHA256', Buffer.from(parts.signingInput), key, parts.signature);
  } catch {
    return null;
  }
  return ok ? checkClaims(parts, 'RS256', nowSeconds) : null;
}
