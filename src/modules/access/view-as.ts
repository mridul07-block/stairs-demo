import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * "View as": the owner sees the app as another person. The cookie names that person and is
 * signed for this owner alone, so it cannot be made by hand or passed to another login.
 */
export const VIEW_AS_COOKIE = 'stairs_view_as';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function signature(secret: string, actorId: string, staffId: string): string {
  return createHmac('sha256', secret).update(`view-as:${actorId}:${staffId}`).digest('base64url');
}

export function signViewAs(secret: string, actorId: string, staffId: string): string {
  return `${staffId}.${signature(secret, actorId, staffId)}`;
}

/** The person named by a cookie this owner was given, or null. */
export function readViewAs(
  secret: string | undefined,
  actorId: string,
  value: string | undefined,
): string | null {
  if (!secret || !value) return null;
  const [staffId, given, ...rest] = value.split('.');
  if (!staffId || !given || rest.length > 0 || !UUID.test(staffId)) return null;
  const expected = Buffer.from(signature(secret, actorId, staffId));
  const actual = Buffer.from(given);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return staffId;
}
