import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { CLIENT_LINK_PURPOSES } from '@/db/schema';

/**
 * The secret in a client's private link (/p/<token>). The token is 32 random bytes; the database
 * keeps only a hash of it mixed with the server's own secret, so neither the table nor the
 * secret alone opens anyone's page.
 */
export type LinkPurpose = (typeof CLIENT_LINK_PURPOSES)[number];

/** How long a link stays open, in days, until Settings says otherwise. */
export const LINK_DAYS: Record<LinkPurpose, number> = { intake: 7, plan: 90 };

const DAY_MS = 86_400_000;
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

/** A new secret: 32 random bytes, written so it is safe in an address. */
export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

/** True only for something that could be one of our tokens. Anything else is never looked up. */
export function looksLikeToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_SHAPE.test(value);
}

/** What is stored in place of the token. */
export function hashToken(token: string, secret: string): string {
  return createHash('sha256').update(`${token}${secret}`).digest('hex');
}

/** Compares two hashes in the same time whether or not they match. */
export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function linkPath(token: string): string {
  return `/p/${token}`;
}

export function expiryFor(purpose: LinkPurpose, now: Date, days = LINK_DAYS[purpose]): Date {
  return new Date(now.getTime() + days * DAY_MS);
}

/** A link opens until it expires or has been used up. */
export function linkIsOpen(link: { expiresAt: Date; usedAt: Date | null }, now: Date): boolean {
  return link.usedAt === null && link.expiresAt.getTime() > now.getTime();
}
