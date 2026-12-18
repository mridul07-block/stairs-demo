import { describe, expect, it } from 'vitest';
import { signWebhookBody, verifyTokenMatches, verifyWebhookSignature } from './webhook-signature';

const secret = 'app-secret-for-tests';
const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

describe('webhook signature', () => {
  it('accepts the signature of the same body under the same secret', () => {
    const header = signWebhookBody(body, secret);
    expect(header).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(verifyWebhookSignature(body, header, secret)).toBe(true);
    expect(verifyWebhookSignature(new TextEncoder().encode(body), header, secret)).toBe(true);
    expect(
      verifyWebhookSignature(body, header.toUpperCase().replace('SHA256', 'sha256'), secret),
    ).toBe(true);
  });

  it('refuses a signature made with another secret', () => {
    expect(verifyWebhookSignature(body, signWebhookBody(body, 'another-secret'), secret)).toBe(
      false,
    );
  });

  it('refuses a body changed after signing', () => {
    expect(verifyWebhookSignature(`${body} `, signWebhookBody(body, secret), secret)).toBe(false);
  });

  it('refuses a malformed header', () => {
    const hex = signWebhookBody(body, secret).slice('sha256='.length);
    expect(verifyWebhookSignature(body, hex, secret)).toBe(false);
    expect(verifyWebhookSignature(body, `sha1=${hex}`, secret)).toBe(false);
    expect(verifyWebhookSignature(body, `sha256=${hex.slice(2)}`, secret)).toBe(false);
    expect(verifyWebhookSignature(body, `sha256=${'z'.repeat(64)}`, secret)).toBe(false);
    expect(verifyWebhookSignature(body, 'sha256=', secret)).toBe(false);
  });

  it('refuses a missing header, and everything when no secret is set', () => {
    expect(verifyWebhookSignature(body, null, secret)).toBe(false);
    expect(verifyWebhookSignature(body, undefined, secret)).toBe(false);
    expect(verifyWebhookSignature(body, '', secret)).toBe(false);
    expect(verifyWebhookSignature(body, signWebhookBody(body, secret), undefined)).toBe(false);
  });
});

describe('verify token', () => {
  it('matches only the exact token, and never when unset', () => {
    expect(verifyTokenMatches('token-1', 'token-1')).toBe(true);
    expect(verifyTokenMatches('token-2', 'token-1')).toBe(false);
    expect(verifyTokenMatches('token-1-longer', 'token-1')).toBe(false);
    expect(verifyTokenMatches(null, 'token-1')).toBe(false);
    expect(verifyTokenMatches('token-1', undefined)).toBe(false);
  });
});
