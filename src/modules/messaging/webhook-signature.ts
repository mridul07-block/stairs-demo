import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Meta signs every webhook and form request with the app secret:
 * `X-Hub-Signature-256: sha256=<hex HMAC-SHA256 of the raw body>`. Check it on the bytes exactly as
 * they arrived, before anything is parsed.
 */
const SIGNATURE = /^sha256=([0-9a-f]{64})$/i;

/** The header Meta would send for this body. */
export function signWebhookBody(body: string | Uint8Array, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

/** True only when the header is the signature of this body under our app secret. */
export function verifyWebhookSignature(
  body: string | Uint8Array,
  header: string | null | undefined,
  secret: string | undefined,
): boolean {
  if (!secret || !header) return false;
  const given = SIGNATURE.exec(header)?.[1];
  if (!given) return false;
  const expected = createHmac('sha256', secret).update(body).digest();
  // Both are 32 bytes here, as timingSafeEqual needs.
  return timingSafeEqual(Buffer.from(given, 'hex'), expected);
}

/**
 * Meta's subscribe check repeats the verify token we gave it. Hashing both first gives them the
 * same length, so the comparison takes the same time whatever was sent.
 */
export function verifyTokenMatches(
  given: string | null | undefined,
  expected: string | undefined,
): boolean {
  if (!expected || !given) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}
