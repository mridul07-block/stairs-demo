'use server';

import { z, ZodError } from 'zod';
import { appDb } from '@/db';
import type { Result } from '@/lib/result';
import { UserError } from '@/lib/result';
import { AccessDeniedError, attempt, type Actor } from '@/modules/access';
import { createLink, LINK_DAYS, openLink, shareLink, type SharedLink } from '@/modules/links';
import { assertCares, intakeStart, type IntakeStart } from './queries';
import { LINK_ENDED, type IntakeDraft, type NoteInput } from './rules';
import { saveIntake, saveNote, saveNoteAndFinish } from './service';

/** Saves the note for a visit. With `finish`, the session is finished too, which uses it up. */
export async function saveNoteAction(input: NoteInput, finish: boolean): Promise<Result> {
  return attempt(async (actor) => {
    if (!finish) {
      const saved = await saveNote(appDb(), actor, input);
      return saved.created ? 'Note saved.' : 'Note changed.';
    }
    const saved = await saveNoteAndFinish(appDb(), actor, input);
    if (saved.notFinished) {
      throw new UserError(
        `The note is saved, but the session is not finished. ${saved.notFinished}`,
      );
    }
    return 'Note saved and session finished.';
  });
}

/** "Send plan link": a fresh link to the client's own plan page, for a client this person sees. */
export async function planLinkAction(clientId: string): Promise<Result<SharedLink>> {
  return attempt(async (actor, user) => {
    const id = z.uuid().parse(clientId);
    await assertCares(appDb(), user, id);
    const link = await appDb().transaction((tx) =>
      createLink(tx, actor, { clientId: id, purpose: 'plan' }),
    );
    return {
      message: `Plan link made. It works for ${LINK_DAYS.plan} days.`,
      data: await shareLink(link.path),
    };
  });
}

/**
 * The client sends their short form. No sign-in: the token in their link says who they are, and
 * they may write only their own form, once. Every way the link can fail gives the same answer.
 */
export async function submitIntakeAction(
  token: string,
  form: IntakeDraft,
): Promise<Result<IntakeStart>> {
  try {
    const db = appDb();
    const link = await openLink(db, z.string().max(100).parse(token));
    if (link?.purpose !== 'intake') return { ok: false, message: LINK_ENDED };
    const actor: Actor = { kind: 'client', clientId: link.clientId };
    await saveIntake(db, actor, { link, form });
    const start = await intakeStart(db, link);
    return { ok: true, data: start ?? { firstName: '', nextVisit: null } };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, message: error.message };
    if (error instanceof AccessDeniedError) return { ok: false, message: LINK_ENDED };
    if (error instanceof ZodError) {
      return { ok: false, message: 'Something is missing. Please check each question.' };
    }
    // Never the error itself: a database error repeats the answers it was given.
    console.error('The short form could not be saved', error instanceof Error ? error.name : '');
    return { ok: false, message: 'That did not work. Please try again.' };
  }
}
