import { describe, expect, it } from 'vitest';
import {
  expiryFor,
  hashToken,
  LINK_DAYS,
  linkIsOpen,
  linkPath,
  looksLikeToken,
  newToken,
  sameHash,
} from './tokens';

const SECRET = 'a-secret-that-is-long-enough-for-the-test';

describe('link tokens', () => {
  it('makes a different 43-character token every time, safe in an address', () => {
    const tokens = new Set(Array.from({ length: 50 }, () => newToken()));
    expect(tokens.size).toBe(50);
    for (const token of tokens) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(looksLikeToken(token)).toBe(true);
      expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    }
  });

  it('refuses anything that is not shaped like a token', () => {
    for (const value of ['', 'abc', `${newToken()}x`, `${newToken().slice(1)}/`, undefined, 7]) {
      expect(looksLikeToken(value)).toBe(false);
    }
  });

  it('hashes the token with the secret, and never stores the token itself', () => {
    const token = newToken();
    const hash = hashToken(token, SECRET);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(hashToken(token, SECRET)).toBe(hash);
    expect(hashToken(token, `${SECRET}!`)).not.toBe(hash);
    expect(hashToken(newToken(), SECRET)).not.toBe(hash);
  });

  it('compares hashes', () => {
    const hash = hashToken(newToken(), SECRET);
    expect(sameHash(hash, hash)).toBe(true);
    expect(sameHash(hash, hashToken(newToken(), SECRET))).toBe(false);
    expect(sameHash(hash, hash.slice(1))).toBe(false);
  });

  it('puts the token in the path', () => {
    expect(linkPath('abc')).toBe('/p/abc');
  });

  it('keeps a form link for 7 days and a plan link for 90', () => {
    const now = new Date('2026-12-18T06:00:00Z');
    expect(LINK_DAYS).toEqual({ intake: 7, plan: 90 });
    expect(expiryFor('intake', now).toISOString()).toBe('2026-12-25T06:00:00.000Z');
    expect(expiryFor('plan', now).toISOString()).toBe('2027-03-18T06:00:00.000Z');
  });

  it('is open until it expires or is used', () => {
    const now = new Date('2026-12-18T06:00:00Z');
    const later = new Date(now.getTime() + 1000);
    const earlier = new Date(now.getTime() - 1000);
    expect(linkIsOpen({ expiresAt: later, usedAt: null }, now)).toBe(true);
    expect(linkIsOpen({ expiresAt: now, usedAt: null }, now)).toBe(false);
    expect(linkIsOpen({ expiresAt: earlier, usedAt: null }, now)).toBe(false);
    expect(linkIsOpen({ expiresAt: later, usedAt: earlier }, now)).toBe(false);
  });
});
