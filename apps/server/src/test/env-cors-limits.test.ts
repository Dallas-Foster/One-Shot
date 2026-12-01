import { describe, expect, it } from 'vitest';
import { createAccountLimiter } from '../auth/account-limit';
import { originMatcher } from '../cors';
import { loadEnv } from '../env';

const BASE = {
  DATABASE_URL: 'postgres://u:p@localhost:5433/db',
  JWT_SECRET: 'x'.repeat(32),
};

describe('loadEnv', () => {
  it('applies defaults and splits CLIENT_ORIGINS', () => {
    const env = loadEnv({
      ...BASE,
      CLIENT_ORIGINS: ' https://a.example , https://*.crazygames.com,',
    });
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(8787);
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.CLIENT_ORIGINS).toEqual(['https://a.example', 'https://*.crazygames.com']);
    expect(env.CRAZYGAMES_PUBLIC_KEY_URL).toBe('https://sdk.crazygames.com/publicKey.json');
    expect(env.RESEND_API_KEY).toBeUndefined();
  });

  it('treats empty strings as unset and parses TRUST_PROXY', () => {
    const env = loadEnv({ ...BASE, RESEND_API_KEY: '', TRUST_PROXY: 'true', PORT: '9000' });
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.TRUST_PROXY).toBe(true);
    expect(env.PORT).toBe(9000);
  });

  it('lists every missing or invalid variable', () => {
    expect(() => loadEnv({ JWT_SECRET: 'short' })).toThrow(/DATABASE_URL[\s\S]*JWT_SECRET/);
  });

  it('requires mail and origins in production; CrazyGames and Stripe can come later', () => {
    expect(() => loadEnv({ ...BASE, NODE_ENV: 'production' })).toThrow(
      /RESEND_API_KEY[\s\S]*MAIL_FROM[\s\S]*CLIENT_ORIGINS/,
    );
    const env = loadEnv({
      ...BASE,
      NODE_ENV: 'production',
      RESEND_API_KEY: 're_123',
      MAIL_FROM: 'ONE JOB <crew@mail.example>',
      CLIENT_ORIGINS: 'https://onejob.example',
    });
    expect(env.NODE_ENV).toBe('production');
    expect(env.CRAZYGAMES_GAME_ID).toBeUndefined();
    expect(env.STRIPE_AUTOMATIC_TAX).toBe(false);
    expect(loadEnv({ ...BASE, STRIPE_AUTOMATIC_TAX: 'true' }).STRIPE_AUTOMATIC_TAX).toBe(true);
  });
});

describe('originMatcher', () => {
  const allowed = originMatcher([
    'http://localhost:5173',
    'https://onejob.example/',
    'https://*.crazygames.com',
  ]);

  it('matches exact origins, ignoring case and a trailing slash in the config', () => {
    expect(allowed('http://localhost:5173')).toBe(true);
    expect(allowed('https://onejob.example')).toBe(true);
    expect(allowed('HTTPS://ONEJOB.EXAMPLE')).toBe(true);
    expect(allowed('http://localhost:5174')).toBe(false);
    expect(allowed('http://onejob.example')).toBe(false);
  });

  it('matches subdomain wildcards but not look-alikes or the bare domain', () => {
    expect(allowed('https://games.crazygames.com')).toBe(true);
    expect(allowed('https://a.b.crazygames.com')).toBe(true);
    expect(allowed('https://crazygames.com')).toBe(false);
    expect(allowed('https://evilcrazygames.com')).toBe(false);
    expect(allowed('https://games.crazygames.com.evil.example')).toBe(false);
    expect(allowed('http://games.crazygames.com')).toBe(false);
  });
});

describe('account limiter', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('allows 3 new accounts per IP per UTC day', () => {
    const limiter = createAccountLimiter();
    const t = 100 * DAY + 1000;
    for (let i = 0; i < 3; i++) {
      expect(limiter.canCreate('1.1.1.1', t)).toBe(true);
      limiter.record('1.1.1.1', t);
    }
    expect(limiter.canCreate('1.1.1.1', t)).toBe(false);
    expect(limiter.canCreate('2.2.2.2', t)).toBe(true);
    expect(limiter.canCreate('1.1.1.1', 101 * DAY)).toBe(true);
  });
});
