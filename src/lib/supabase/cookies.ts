import type { CookieOptions } from '@supabase/ssr';

/** Session cookies: never readable by page scripts, sent only over HTTPS (or to this PC). */
export const authCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
} satisfies CookieOptions;
