import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { serverEnv } from './lib/env';
import { authCookieOptions } from './lib/supabase/cookies';

/**
 * Runs before every staff page: refreshes the sign-in session cookies on our server and sends
 * anyone without a session to sign in, remembering where they were going. Whether the session
 * belongs to an active staff member, and what that person may open, is checked by the pages
 * (src/modules/access). API addresses and client links guard themselves and are not matched.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = serverEnv();
  const refreshed: { name: string; value: string; options: CookieOptions }[] = [];

  let signedIn = false;
  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      cookieOptions: authCookieOptions,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const cookie of list) {
            request.cookies.set(cookie.name, cookie.value);
            refreshed.push(cookie);
          }
        },
      },
    });
    const { data } = await supabase.auth.getClaims();
    signedIn = Boolean(data?.claims.sub);
  }

  let response: NextResponse;
  if (!signedIn && pathname !== '/sign-in') {
    const signIn = request.nextUrl.clone();
    signIn.pathname = '/sign-in';
    signIn.search =
      pathname === '/' ? '' : `?${new URLSearchParams({ next: pathname + search }).toString()}`;
    response = NextResponse.redirect(signIn);
  } else {
    response = NextResponse.next({ request });
  }
  for (const { name, value, options } of refreshed) {
    response.cookies.set(name, value, { ...options, ...authCookieOptions });
  }
  return response;
}

export const config = {
  // Everything except API addresses, client links, Next's own files and files with an extension.
  matcher: ['/((?!api/|p/|_next/|.*\\.[a-zA-Z0-9]+$).*)'],
};
