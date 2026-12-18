import 'server-only';
import { ZodError } from 'zod';
import type { Result } from '@/lib/result';
import { UserError } from '@/lib/result';
import type { Actor } from './actor';
import { AccessDeniedError, currentUser, type CurrentUser } from './session';

/**
 * Wraps the body of a server action. It finds who is asking, runs the work, and turns anything
 * that goes wrong into a sentence for the person: a rule they hit, a refusal, or a plain apology.
 * The work returns the line to show on success, or a line with data.
 */
export async function attempt<T = undefined>(
  work: (
    actor: Extract<Actor, { kind: 'staff' }>,
    user: CurrentUser,
  ) => Promise<string | { message?: string; data: T } | undefined>,
): Promise<Result<T>> {
  try {
    const user = await currentUser();
    if (!user) return { ok: false, message: 'You have been signed out. Please sign in again.' };
    const done = await work({ kind: 'staff', user }, user);
    if (typeof done === 'object') return { ok: true, message: done.message, data: done.data };
    return { ok: true, message: done };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, message: error.message };
    if (error instanceof AccessDeniedError) {
      return { ok: false, message: 'Your role is not allowed to do that.' };
    }
    if (error instanceof ZodError) {
      return { ok: false, message: 'Something in the form is missing or not valid.' };
    }
    console.error('Action failed', error);
    return { ok: false, message: 'That did not work. Please try again.' };
  }
}
