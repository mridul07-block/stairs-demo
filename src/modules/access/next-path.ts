/**
 * Where to go after signing in: the page the person asked for, never another site and never
 * back to the sign-in page. Anything else goes to `home`, the person's landing screen.
 */
export function safeNextPath(next: unknown, home: string): string {
  if (typeof next !== 'string' || !next.startsWith('/')) return home;
  if (next.startsWith('//') || next.includes('\\')) return home;
  let url: URL;
  try {
    url = new URL(next, 'https://stairs.invalid');
  } catch {
    return home;
  }
  if (url.origin !== 'https://stairs.invalid') return home;
  if (url.pathname === '/' || /^\/(sign-in|api|p)(\/|$)/.test(url.pathname)) return home;
  return `${url.pathname}${url.search}`;
}
