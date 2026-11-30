import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SESSION_TTL_SECONDS, signSession, verifyRs256, verifySession } from '../auth/jwt';
import { rsaKeys, signJwt } from './helpers';

const SECRET = 'unit-test-secret-0123456789abcdef-xyz';
const USER = { id: '6f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f', kind: 'guest' as const };
const NOW = 1_800_000_000;

const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');

describe('session JWT (HS256)', () => {
  it('round-trips and expires after 30 days', () => {
    const token = signSession(USER, SECRET, NOW);
    expect(verifySession(token, SECRET, NOW)).toEqual({
      sub: USER.id,
      kind: 'guest',
      iat: NOW,
      exp: NOW + SESSION_TTL_SECONDS,
    });
    expect(verifySession(token, SECRET, NOW + SESSION_TTL_SECONDS - 1)).not.toBeNull();
    expect(verifySession(token, SECRET, NOW + SESSION_TTL_SECONDS)).toBeNull();
  });

  it('rejects a wrong secret, a tampered payload and garbage', () => {
    const token = signSession(USER, SECRET, NOW);
    expect(verifySession(token, `${SECRET}!`, NOW)).toBeNull();
    const [h, , s] = token.split('.');
    const forged = `${h}.${enc({ sub: USER.id, kind: 'email', iat: NOW, exp: NOW + 99 })}.${s}`;
    expect(verifySession(forged, SECRET, NOW)).toBeNull();
    expect(verifySession('not.a.jwt', SECRET, NOW)).toBeNull();
    expect(verifySession('', SECRET, NOW)).toBeNull();
  });

  it('rejects alg none and other algorithms even with a valid HMAC', () => {
    const claims = { sub: USER.id, kind: 'guest', iat: NOW, exp: NOW + 60 };
    const none = `${enc({ alg: 'none' })}.${enc(claims)}.`;
    expect(verifySession(none, SECRET, NOW)).toBeNull();
    const input = `${enc({ alg: 'HS512' })}.${enc(claims)}`;
    const sig = createHmac('sha256', SECRET).update(input).digest('base64url');
    expect(verifySession(`${input}.${sig}`, SECRET, NOW)).toBeNull();
  });

  it('rejects well-signed tokens with invalid claims', () => {
    const input = `${enc({ alg: 'HS256' })}.${enc({ sub: 'nope', kind: 'guest', iat: NOW, exp: NOW + 60 })}`;
    const sig = createHmac('sha256', SECRET).update(input).digest('base64url');
    expect(verifySession(`${input}.${sig}`, SECRET, NOW)).toBeNull();
  });
});

describe('verifyRs256', () => {
  const { privateKey, publicPem } = rsaKeys();
  const other = rsaKeys();

  it('accepts a token signed by the matching key', () => {
    const token = signJwt(privateKey, { userId: 'u1', exp: NOW + 60 });
    expect(verifyRs256(token, publicPem, NOW)).toEqual({ userId: 'u1', exp: NOW + 60 });
  });

  it('rejects other keys, expiry, missing exp and a bad PEM', () => {
    expect(verifyRs256(signJwt(other.privateKey, { exp: NOW + 60 }), publicPem, NOW)).toBeNull();
    expect(verifyRs256(signJwt(privateKey, { exp: NOW }), publicPem, NOW)).toBeNull();
    expect(verifyRs256(signJwt(privateKey, { userId: 'u1' }), publicPem, NOW)).toBeNull();
    expect(verifyRs256(signJwt(privateKey, { exp: NOW + 60 }), 'not a key', NOW)).toBeNull();
  });

  it('rejects HS256 tokens that use the public key as the HMAC secret', () => {
    const input = `${enc({ alg: 'HS256' })}.${enc({ userId: 'u1', exp: NOW + 60 })}`;
    const sig = createHmac('sha256', publicPem).update(input).digest('base64url');
    expect(verifyRs256(`${input}.${sig}`, publicPem, NOW)).toBeNull();
  });

  it('rejects an RS256 signature under a header claiming another alg', () => {
    const token = signJwt(privateKey, { exp: NOW + 60 }, { alg: 'RS512' });
    expect(verifyRs256(token, publicPem, NOW)).toBeNull();
  });
});
