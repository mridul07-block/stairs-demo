/** Helpers for the address bar: screens keep "which day, which panel is open" in the address. */

export type SearchParams = Record<string, string | string[] | undefined>;

/** One value of a search parameter, or undefined. */
export function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * The same page with some parameters changed. A value of null or undefined removes it.
 * For example hrefWith('/calendar', params, { visit: null }) closes the visit panel.
 */
export function hrefWith(
  path: string,
  current: SearchParams,
  changes: Record<string, string | number | null | undefined>,
): string {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(current)) {
    const first = one(value);
    if (first !== undefined && !(key in changes)) next.set(key, first);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value !== null && value !== undefined && value !== '') next.set(key, String(value));
  }
  const query = next.toString();
  return query ? `${path}?${query}` : path;
}
