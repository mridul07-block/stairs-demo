/**
 * Postgres error codes the app reacts to. The driver's error can arrive wrapped by the query
 * builder, so the code is looked for on the error and on its cause.
 */
export const PG = {
  /** An exclusion rule refused the row: the time is already taken. */
  overlap: '23P01',
  unique: '23505',
} as const;

export function pgCode(error: unknown): string | undefined {
  for (let at: unknown = error, depth = 0; at && depth < 4; depth += 1) {
    if (typeof at !== 'object') return undefined;
    const code = (at as { code?: unknown }).code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code;
    at = (at as { cause?: unknown }).cause;
  }
  return undefined;
}
