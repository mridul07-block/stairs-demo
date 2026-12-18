import 'server-only';
import { and, asc, eq, gt, inArray } from 'drizzle-orm';
import { ZodError } from 'zod';
import { pgCode, type Db, type Tx } from '@/db';
import {
  appointment,
  clientExercise,
  exercise,
  intake,
  packageType,
  sessionNote,
} from '@/db/schema';
import { UserError } from '@/lib/result';
import { AccessDeniedError, assertActor, type Actor } from '@/modules/access';
import { audit } from '@/modules/audit';
import { spendLink, type OpenLink } from '@/modules/links';
import { markVisitChanged, stepVisit } from '@/modules/scheduling';
import {
  intakeFormSchema,
  intakeRow,
  LINK_ENDED,
  noteInputSchema,
  visitTakesNote,
  writesThisNote,
  type NoteBody,
} from './rules';

/**
 * Writes of health data: the client's short form and the session note. Each checks who is
 * asking, does its work in one transaction and adds one audit line. The audit line never holds
 * an answer or a word of a note.
 */

/** The link was wrong, expired or already used. One message for all three. */
export class LinkEndedError extends UserError {
  override name = 'LinkEndedError';
  constructor() {
    super(LINK_ENDED);
  }
}

/**
 * A database error names the values of the query that failed. Here those are health answers, so
 * what is thrown on (and logged by whoever catches it) carries only the error code.
 */
export class CareSaveError extends Error {
  override name = 'CareSaveError';
  constructor(what: string, cause: unknown) {
    super(`${what} could not be saved (database code ${pgCode(cause) ?? 'none'}).`);
  }
}

async function guarded<T>(what: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (
      error instanceof UserError ||
      error instanceof AccessDeniedError ||
      error instanceof ZodError
    ) {
      throw error;
    }
    throw new CareSaveError(what, error);
  }
}

/**
 * Saves the short form a client filled in through their private link, and uses the link up.
 *
 * `assertActor` gives a client no permission for this, so the rule is checked here: only a client
 * acts, only for themself, and only through a form link that is theirs and still open. Staff do
 * not fill the form in; on the desk's tablet the client's own link is opened.
 */
export async function saveIntake(
  db: Db,
  actor: Actor,
  input: { link: OpenLink; form: unknown },
  now = new Date(),
): Promise<{ intakeId: string }> {
  const { link } = input;
  if (actor.kind !== 'client' || actor.clientId !== link.clientId || link.purpose !== 'intake') {
    throw new AccessDeniedError('clients.edit');
  }
  const row = intakeRow(intakeFormSchema.parse(input.form));
  return guarded('The form', () =>
    db.transaction(async (tx) => {
      // Exactly one save per link, and only while it belongs to this client and is open.
      if (!(await spendLink(tx, link, now))) throw new LinkEndedError();
      const [visit] = await tx
        .select({ id: appointment.id })
        .from(appointment)
        .where(
          and(
            eq(appointment.clientId, link.clientId),
            gt(appointment.endsAt, now),
            inArray(appointment.status, ['booked', 'arrived', 'in_session']),
          ),
        )
        .orderBy(asc(appointment.startsAt))
        .limit(1);
      const [made] = await tx
        .insert(intake)
        .values({
          clientId: link.clientId,
          appointmentId: visit?.id ?? null,
          answers: row.answers,
          pain: row.pain,
          warningSigns: row.warningSigns,
          consentAt: now,
          submittedAt: now,
        })
        .returning({ id: intake.id });
      if (!made) throw new Error('no intake row');
      await audit(tx, actor, 'intake.submit', 'intake', made.id, { linkId: link.linkId });
      // The front desk may have this visit open: its panel should say "filled in" by itself.
      if (visit) await markVisitChanged(tx, visit.id);
      return { intakeId: made.id };
    }),
  );
}

/** Makes the client's active exercises match the list given: adds, changes the dose, retires. */
async function setExercises(
  tx: Tx,
  input: { clientId: string; staffId: string; wanted: { exerciseId: string; dose: string }[] },
): Promise<void> {
  const wantedIds = input.wanted.map((item) => item.exerciseId);
  if (wantedIds.length > 0) {
    const known = await tx
      .select({ id: exercise.id })
      .from(exercise)
      .where(and(inArray(exercise.id, wantedIds), eq(exercise.active, true)));
    if (known.length !== wantedIds.length) {
      throw new UserError('One of those exercises is no longer on the list. Choose another.');
    }
  }
  const current = await tx
    .select({
      id: clientExercise.id,
      exerciseId: clientExercise.exerciseId,
      dose: clientExercise.dose,
    })
    .from(clientExercise)
    .where(and(eq(clientExercise.clientId, input.clientId), eq(clientExercise.active, true)));
  const retired = current.filter((row) => !wantedIds.includes(row.exerciseId));
  if (retired.length > 0) {
    await tx
      .update(clientExercise)
      .set({ active: false })
      .where(
        inArray(
          clientExercise.id,
          retired.map((row) => row.id),
        ),
      );
  }
  for (const item of input.wanted) {
    const had = current.find((row) => row.exerciseId === item.exerciseId);
    if (!had) {
      await tx.insert(clientExercise).values({
        clientId: input.clientId,
        exerciseId: item.exerciseId,
        staffId: input.staffId,
        dose: item.dose,
      });
    } else if (had.dose !== item.dose) {
      await tx.update(clientExercise).set({ dose: item.dose }).where(eq(clientExercise.id, had.id));
    }
  }
}

export interface SavedNote {
  noteId: string;
  /** False when an existing note was changed. */
  created: boolean;
  /** The visit's status when the note was saved. */
  visitStatus: string;
}

/**
 * Writes or changes the note for one visit, and for a first visit the exercises given. Only the
 * person who gave the session may write it. The owner would be let through here too, but
 * `notes.write` (checked first) does not list the owner today, so an owner writes a note by
 * viewing the app as that physio or coach.
 */
export async function saveNote(
  db: Db,
  actor: Actor,
  raw: unknown,
  now = new Date(),
): Promise<SavedNote> {
  const input = noteInputSchema.parse(raw);
  return guarded('The note', () =>
    db.transaction(async (tx) => {
      const [visit] = await tx
        .select({
          id: appointment.id,
          branchId: appointment.branchId,
          staffId: appointment.staffId,
          clientId: appointment.clientId,
          startsAt: appointment.startsAt,
          status: appointment.status,
          firstVisit: appointment.firstVisit,
        })
        .from(appointment)
        .where(eq(appointment.id, input.appointmentId))
        .limit(1)
        .for('update');
      if (!visit) throw new UserError('That visit could not be found.');
      assertActor(actor, 'notes.write', { branchId: visit.branchId });
      if (
        actor.kind !== 'staff' ||
        !writesThisNote({ role: actor.user.role, staffId: actor.user.staff.id }, visit.staffId)
      ) {
        throw new AccessDeniedError('notes.write');
      }
      if (!visitTakesNote(visit, now)) {
        throw new UserError('This visit has not happened, so there is nothing to write up yet.');
      }
      const [existing] = await tx
        .select({ id: sessionNote.id, firstVisit: sessionNote.firstVisit })
        .from(sessionNote)
        .where(eq(sessionNote.appointmentId, visit.id))
        .limit(1);
      const first = existing?.firstVisit ?? visit.firstVisit;
      if ((input.kind === 'first') !== first) {
        throw new UserError('This form does not match the visit. Close it and open it again.');
      }

      let body: NoteBody;
      if (input.kind === 'first') {
        let suggested: { id: string; name: string } | undefined;
        if (input.packageTypeId) {
          [suggested] = await tx
            .select({ id: packageType.id, name: packageType.name })
            .from(packageType)
            .where(and(eq(packageType.id, input.packageTypeId), eq(packageType.active, true)))
            .limit(1);
          if (!suggested) throw new UserError('That package is no longer sold. Choose another.');
        }
        body = {
          ...(input.movement ? { movement: input.movement } : {}),
          ...(input.strength ? { strength: input.strength } : {}),
          finding: input.finding,
          plan: input.plan,
          ...(suggested
            ? { suggestedPackage: suggested.name, suggestedPackageId: suggested.id }
            : {}),
        };
      } else {
        body = { done: input.done, ...(input.next ? { next: input.next } : {}) };
      }

      const [saved] = await tx
        .insert(sessionNote)
        .values({
          appointmentId: visit.id,
          clientId: visit.clientId,
          staffId: visit.staffId,
          firstVisit: first,
          pain: input.pain,
          body,
        })
        .onConflictDoUpdate({
          target: sessionNote.appointmentId,
          set: { pain: input.pain, body },
        })
        .returning({ id: sessionNote.id });
      if (!saved) throw new Error('no note row');
      if (input.kind === 'first') {
        await setExercises(tx, {
          clientId: visit.clientId,
          staffId: visit.staffId,
          wanted: input.exercises,
        });
      }
      await audit(tx, actor, existing ? 'note.edit' : 'note.write', 'session_note', saved.id, {
        appointmentId: visit.id,
        firstVisit: first,
        ...(input.kind === 'first' ? { exercises: input.exercises.length } : {}),
      });
      return { noteId: saved.id, created: !existing, visitStatus: visit.status };
    }),
  );
}

/**
 * "Save and finish": the note, then the visit is finished through the one booking path, which
 * uses the session up. `stepVisit` opens its own transaction and cannot join ours, so it runs
 * straight after the note is safely saved. If finishing is refused the note stays, and the
 * reason comes back in `notFinished`.
 */
export async function saveNoteAndFinish(
  db: Db,
  actor: Actor,
  raw: unknown,
  now = new Date(),
): Promise<SavedNote & { notFinished?: string }> {
  const saved = await saveNote(db, actor, raw, now);
  if (saved.visitStatus === 'done') return saved;
  try {
    await stepVisit(
      db,
      actor,
      { appointmentId: noteInputSchema.parse(raw).appointmentId, step: 'finish' },
      now,
    );
    return { ...saved, visitStatus: 'done' };
  } catch (error) {
    if (error instanceof UserError) return { ...saved, notFinished: error.message };
    throw error;
  }
}
