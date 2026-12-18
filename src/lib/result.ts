/**
 * What every server action answers: it worked (with a short line to show), or it did not (with a
 * line the person can act on). Actions never throw to the browser.
 */
export type Result<T = undefined> =
  { ok: true; message?: string; data?: T } | { ok: false; message: string };

/**
 * Something the person can fix by choosing differently. Its message is written for them and is
 * safe to show. Anything else that goes wrong is logged and shown as a plain apology.
 */
export class UserError extends Error {
  override name = 'UserError';
}
