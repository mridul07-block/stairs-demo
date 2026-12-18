import { and, eq, inArray, ne, notInArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import {
  appointment,
  auditEvent,
  branch,
  client,
  clientExercise,
  clientLink,
  exercise,
  intake,
  service,
  sessionNote,
  staff,
  staffBranch,
} from '@/db/schema';
import { localTestDb, removeTestClients } from '@/db/testing';
import { addDays, atIst, istDay } from '@/lib/ist';
import {
  AccessDeniedError,
  SYSTEM,
  type Actor,
  type CurrentUser,
  type Role,
} from '@/modules/access';
import { createLink, openLink, type OpenLink } from '@/modules/links';
import { liveVersion } from '@/modules/scheduling';
import {
  clientCare,
  intakeStart,
  intakeStatus,
  myClients,
  myDay,
  noteSheet,
  planForLink,
} from './queries';
import type { IntakeForm } from './rules';
import { LinkEndedError, saveIntake, saveNote, saveNoteAndFinish } from './service';

/**
 * The care rules against the real database on this PC: private links, the client's form, session
 * notes, and who may read health data. Skipped when no local database is configured. Everything
 * made here is removed again at the end.
 */
process.env.LINK_SECRET ??= 'only-for-tests-0123456789-0123456789-0123456789';

const local = localTestDb();
const DAY_MS = 86_400_000;

const FORM: IntakeForm = {
  areas: ['lower_back', 'left_knee'],
  since: '3 to 6 weeks',
  pain: 6,
  worse: ['Running'],
  worseOther: '',
  history: '',
  signs: { numbness: true, night: false, bladder: false, weight: false, fall: false, fever: false },
  goal: 'Zz private goal text',
  consent: true,
};

describe.skipIf(!local)('care, against the database', () => {
  const db = local?.db as Db;
  const now = new Date();
  const made: string[] = [];
  let branchId = '';
  let serviceId = '';
  let exerciseIds: string[] = [];
  let physio: CurrentUser;
  let colleague: CurrentUser;
  let frontDesk: CurrentUser;
  let marketing: CurrentUser;
  let owner: CurrentUser;
  let visitCount = 0;

  const actorOf = (user: CurrentUser): Actor => ({ kind: 'staff', user });

  /** A real staff member with this role, so audit lines can name them. */
  async function userOf(role: Role, inBranch: boolean, not: string[] = []): Promise<CurrentUser> {
    const rows = await db
      .select({ id: staff.id, fullName: staff.fullName, role: staff.role, title: staff.title })
      .from(staff)
      .leftJoin(staffBranch, eq(staffBranch.staffId, staff.id))
      .where(
        and(
          eq(staff.role, role),
          eq(staff.active, true),
          inBranch ? eq(staffBranch.branchId, branchId) : undefined,
          not.length > 0 ? notInArray(staff.id, not) : undefined,
        ),
      )
      .limit(1);
    const person = rows[0];
    if (!person) throw new Error(`Fill the database first: no ${role} found.`);
    const places = await db
      .select({ branchId: staffBranch.branchId })
      .from(staffBranch)
      .where(eq(staffBranch.staffId, person.id));
    const full = { ...person, branchIds: places.map((row) => row.branchId) };
    return { actor: full, staff: full, role, viewingAs: false };
  }

  async function newClient(): Promise<string> {
    const [person] = await db
      .insert(client)
      .values({ fullName: `Zz Care ${String(made.length + 1)}`, homeBranchId: branchId })
      .returning({ id: client.id });
    if (!person) throw new Error('no client');
    made.push(person.id);
    return person.id;
  }

  /** A visit in the small hours of yesterday, when nobody real is booked, already under way. */
  async function newVisit(clientId: string, staffId: string, firstVisit: boolean) {
    const startsAt = atIst(addDays(istDay(now), -1), 60 + visitCount * 60);
    visitCount += 1;
    const [row] = await db
      .insert(appointment)
      .values({
        branchId,
        staffId,
        clientId,
        serviceId,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 45 * 60_000),
        status: 'in_session',
        arrivedAt: startsAt,
        startedAt: startsAt,
        firstVisit,
        pricePaise: 100,
      })
      .returning({ id: appointment.id });
    if (!row) throw new Error('no visit');
    return row.id;
  }

  const firstNote = (appointmentId: string) => ({
    kind: 'first' as const,
    appointmentId,
    pain: 7,
    movement: 'Zz movement text',
    strength: '',
    finding: 'Zz finding text',
    plan: 'Zz plan text',
    packageTypeId: null,
    exercises: exerciseIds.map((exerciseId) => ({ exerciseId, dose: '3 sets of 10' })),
  });

  beforeAll(async () => {
    const [place] = await db.select().from(branch).where(eq(branch.slug, 'koramangala'));
    const [physioService] = await db.select().from(service).where(eq(service.key, 'physio'));
    const moves = await db.select({ id: exercise.id }).from(exercise).limit(2);
    if (!place || !physioService || moves.length < 2) {
      throw new Error('Fill the database first: pnpm demo:reset');
    }
    branchId = place.id;
    serviceId = physioService.id;
    exerciseIds = moves.map((row) => row.id);
    physio = await userOf('physio', true);
    colleague = await userOf('physio', true, [physio.staff.id]);
    frontDesk = await userOf('front_desk', true);
    marketing = await userOf('marketing', false);
    owner = await userOf('owner', false);
  });

  afterAll(async () => {
    if (made.length > 0) {
      const ids = async (rows: Promise<{ id: string }[]>) => (await rows).map((row) => row.id);
      const mine = [
        ...(await ids(
          db
            .select({ id: sessionNote.id })
            .from(sessionNote)
            .where(inArray(sessionNote.clientId, made)),
        )),
        ...(await ids(
          db.select({ id: intake.id }).from(intake).where(inArray(intake.clientId, made)),
        )),
        ...(await ids(
          db
            .select({ id: clientLink.id })
            .from(clientLink)
            .where(inArray(clientLink.clientId, made)),
        )),
      ];
      await db.transaction(async (tx) => {
        // Audit lines and notes normally cannot be removed; the rules are off for this cleanup.
        await tx.execute(sql`set local session_replication_role = replica`);
        if (mine.length > 0) await tx.delete(auditEvent).where(inArray(auditEvent.entityId, mine));
        await tx.delete(sessionNote).where(inArray(sessionNote.clientId, made));
        await tx.delete(clientExercise).where(inArray(clientExercise.clientId, made));
        await tx.delete(intake).where(inArray(intake.clientId, made));
        await tx.delete(clientLink).where(inArray(clientLink.clientId, made));
      });
      await removeTestClients(db, made);
    }
    await local?.close();
  });

  it('a link opens for its client and purpose, and not once it has expired', async () => {
    const clientId = await newClient();
    const form = await createLink(db, SYSTEM, { clientId, purpose: 'intake' }, now);
    const plan = await createLink(db, SYSTEM, { clientId, purpose: 'plan' }, now);
    expect(form.path).toBe(`/p/${form.token}`);

    expect(await openLink(db, form.token, now)).toEqual({
      linkId: form.linkId,
      clientId,
      purpose: 'intake',
    });
    expect(await openLink(db, plan.token, now)).toMatchObject({ clientId, purpose: 'plan' });

    // Only a hash is kept.
    const stored = await db.select().from(clientLink).where(eq(clientLink.clientId, clientId));
    expect(stored).toHaveLength(2);
    expect(JSON.stringify(stored)).not.toContain(form.token);

    // Wrong tokens.
    expect(await openLink(db, 'nonsense', now)).toBeNull();
    const last = form.token.slice(-1) === 'A' ? 'B' : 'A';
    expect(await openLink(db, `${form.token.slice(0, -1)}${last}`, now)).toBeNull();

    // A form link lasts 7 days, a plan link 90.
    const day = (count: number) => new Date(now.getTime() + count * DAY_MS);
    expect(await openLink(db, form.token, day(6))).not.toBeNull();
    expect(await openLink(db, form.token, day(8))).toBeNull();
    expect(await openLink(db, plan.token, day(89))).not.toBeNull();
    expect(await openLink(db, plan.token, day(91))).toBeNull();

    // Each page takes only its own kind of link.
    const opened = (await openLink(db, form.token, now)) as OpenLink;
    const openedPlan = (await openLink(db, plan.token, now)) as OpenLink;
    await expect(planForLink(db, opened, now)).rejects.toThrow(AccessDeniedError);
    await expect(intakeStart(db, openedPlan, now)).rejects.toThrow(AccessDeniedError);
    expect(await planForLink(db, openedPlan, now)).toMatchObject({ firstName: 'Zz', pain: [] });
    expect(await intakeStart(db, opened, now)).toEqual({ firstName: 'Zz', nextVisit: null });
    await expect(
      saveIntake(db, { kind: 'client', clientId }, { link: openedPlan, form: FORM }, now),
    ).rejects.toThrow(AccessDeniedError);
  });

  it('the form is saved once through its link, and then the link has ended', async () => {
    const clientId = await newClient();
    const made = await createLink(db, SYSTEM, { clientId, purpose: 'intake' }, now);
    const link = (await openLink(db, made.token, now)) as OpenLink;
    const actor: Actor = { kind: 'client', clientId };

    const saved = await saveIntake(db, actor, { link, form: FORM }, now);
    const [row] = await db.select().from(intake).where(eq(intake.id, saved.intakeId));
    expect(row).toMatchObject({
      clientId,
      pain: 6,
      warningSigns: ['Numbness or tingling'],
      answers: {
        areas: ['lower_back', 'left_knee'],
        since: '3 to 6 weeks',
        worse: 'Running',
        history: 'Nothing to report',
        goal: 'Zz private goal text',
      },
    });

    expect(await openLink(db, made.token, now)).toBeNull();
    await expect(saveIntake(db, actor, { link, form: FORM }, now)).rejects.toThrow(LinkEndedError);
    const rows = await db
      .select({ id: intake.id })
      .from(intake)
      .where(eq(intake.clientId, clientId));
    expect(rows).toHaveLength(1);

    // The audit line says who and which link, never an answer.
    const [line] = await db
      .select()
      .from(auditEvent)
      .where(and(eq(auditEvent.entity, 'intake'), eq(auditEvent.entityId, saved.intakeId)));
    expect(line?.actorKind).toBe('client');
    expect(JSON.stringify(line?.detail)).not.toMatch(/goal|knee|Numbness/);

    // An incomplete form uses nothing up.
    const again = await createLink(db, SYSTEM, { clientId, purpose: 'intake' }, now);
    const open = (await openLink(db, again.token, now)) as OpenLink;
    await expect(
      saveIntake(db, actor, { link: open, form: { ...FORM, consent: false } }, now),
    ).rejects.toThrow();
    expect(await openLink(db, again.token, now)).not.toBeNull();
  });

  it('sending the form tells open calendars that the visit has changed', async () => {
    const clientId = await newClient();
    // A visit still to come, in the small hours three weeks out, when nobody real is booked.
    const startsAt = atIst(addDays(istDay(now), 21), 60);
    const [visit] = await db
      .insert(appointment)
      .values({
        branchId,
        staffId: physio.staff.id,
        clientId,
        serviceId,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 45 * 60_000),
        status: 'booked',
        firstVisit: true,
        pricePaise: 100,
      })
      .returning({ id: appointment.id });
    if (!visit) throw new Error('no visit');
    const before = await liveVersion(db, branchId);

    const made = await createLink(db, SYSTEM, { clientId, purpose: 'intake' }, now);
    const link = (await openLink(db, made.token, now)) as OpenLink;
    const saved = await saveIntake(db, { kind: 'client', clientId }, { link, form: FORM }, now);

    const [row] = await db.select().from(intake).where(eq(intake.id, saved.intakeId));
    expect(row?.appointmentId).toBe(visit.id);
    expect(await liveVersion(db, branchId)).toBeGreaterThan(before);
  });

  it("a client's link cannot write another client's form", async () => {
    const [mine, theirs] = [await newClient(), await newClient()];
    const myLink = await createLink(db, SYSTEM, { clientId: mine, purpose: 'intake' }, now);
    const theirLink = await createLink(db, SYSTEM, { clientId: theirs, purpose: 'intake' }, now);
    const open = (await openLink(db, myLink.token, now)) as OpenLink;
    const theirOpen = (await openLink(db, theirLink.token, now)) as OpenLink;
    const me: Actor = { kind: 'client', clientId: mine };

    // My identity with their link; my link re-pointed at them; their link re-labelled as mine.
    await expect(saveIntake(db, me, { link: theirOpen, form: FORM }, now)).rejects.toThrow(
      AccessDeniedError,
    );
    await expect(
      saveIntake(db, me, { link: { ...open, clientId: theirs }, form: FORM }, now),
    ).rejects.toThrow(AccessDeniedError);
    await expect(
      saveIntake(db, me, { link: { ...theirOpen, clientId: mine }, form: FORM }, now),
    ).rejects.toThrow(LinkEndedError);
    // Staff and the app itself do not fill the form in either.
    await expect(
      saveIntake(db, actorOf(frontDesk), { link: theirOpen, form: FORM }, now),
    ).rejects.toThrow(AccessDeniedError);
    await expect(saveIntake(db, SYSTEM, { link: theirOpen, form: FORM }, now)).rejects.toThrow(
      AccessDeniedError,
    );

    const rows = await db
      .select({ id: intake.id })
      .from(intake)
      .where(inArray(intake.clientId, [mine, theirs]));
    expect(rows).toHaveLength(0);
    expect(await openLink(db, theirLink.token, now)).not.toBeNull();
  });

  it('a new link ends the earlier one of the same kind, and leaves the other kind alone', async () => {
    const clientId = await newClient();
    const firstPlan = await createLink(db, SYSTEM, { clientId, purpose: 'plan' }, now);
    const form = await createLink(db, SYSTEM, { clientId, purpose: 'intake' }, now);
    const later = new Date(now.getTime() + 60_000);
    const secondPlan = await createLink(db, SYSTEM, { clientId, purpose: 'plan' }, later);
    expect(await openLink(db, firstPlan.token, later)).toBeNull();
    expect(await openLink(db, secondPlan.token, later)).toMatchObject({
      clientId,
      purpose: 'plan',
    });
    expect(await openLink(db, form.token, later)).toMatchObject({ clientId, purpose: 'intake' });
  });

  it('only the right people make links', async () => {
    const clientId = await newClient();
    const ask = (actor: Actor, purpose: 'intake' | 'plan') =>
      createLink(db, actor, { clientId, purpose }, now);
    await expect(ask({ kind: 'client', clientId }, 'intake')).rejects.toThrow(AccessDeniedError);
    await expect(ask({ kind: 'client', clientId }, 'plan')).rejects.toThrow(AccessDeniedError);
    await expect(ask(actorOf(marketing), 'intake')).rejects.toThrow(AccessDeniedError);
    await expect(ask(actorOf(marketing), 'plan')).rejects.toThrow(AccessDeniedError);
    await expect(ask(actorOf(frontDesk), 'plan')).rejects.toThrow(AccessDeniedError);
    expect((await ask(actorOf(frontDesk), 'intake')).path).toMatch(/^\/p\/[\w-]{43}$/);
    expect((await ask(actorOf(physio), 'plan')).path).toMatch(/^\/p\/[\w-]{43}$/);
  });

  it('a physio writes the note for their own visit, and nobody else can', async () => {
    const clientId = await newClient();
    const visitId = await newVisit(clientId, physio.staff.id, true);

    await expect(saveNote(db, actorOf(colleague), firstNote(visitId), now)).rejects.toThrow(
      AccessDeniedError,
    );
    await expect(saveNote(db, actorOf(frontDesk), firstNote(visitId), now)).rejects.toThrow(
      AccessDeniedError,
    );
    await expect(saveNote(db, actorOf(marketing), firstNote(visitId), now)).rejects.toThrow(
      AccessDeniedError,
    );
    // `notes.write` does not list the owner; an owner writes by viewing as the physio.
    await expect(saveNote(db, actorOf(owner), firstNote(visitId), now)).rejects.toThrow(
      AccessDeniedError,
    );
    await expect(saveNote(db, SYSTEM, firstNote(visitId), now)).rejects.toThrow(AccessDeniedError);
    await expect(
      saveNote(db, { kind: 'client', clientId }, firstNote(visitId), now),
    ).rejects.toThrow(AccessDeniedError);
    expect(
      await db
        .select({ id: sessionNote.id })
        .from(sessionNote)
        .where(eq(sessionNote.clientId, clientId)),
    ).toHaveLength(0);

    const saved = await saveNote(db, actorOf(physio), firstNote(visitId), now);
    expect(saved.created).toBe(true);
    const [note] = await db.select().from(sessionNote).where(eq(sessionNote.id, saved.noteId));
    expect(note).toMatchObject({
      appointmentId: visitId,
      clientId,
      staffId: physio.staff.id,
      firstVisit: true,
      pain: 7,
      body: { movement: 'Zz movement text', finding: 'Zz finding text', plan: 'Zz plan text' },
    });
    const given = await db
      .select({ exerciseId: clientExercise.exerciseId, active: clientExercise.active })
      .from(clientExercise)
      .where(eq(clientExercise.clientId, clientId));
    expect(given).toHaveLength(2);

    // The audit line names the note and the visit, never a word of it.
    const [line] = await db
      .select()
      .from(auditEvent)
      .where(and(eq(auditEvent.entity, 'session_note'), eq(auditEvent.entityId, saved.noteId)));
    expect(line).toMatchObject({ action: 'note.write', actorStaffId: physio.staff.id });
    expect(JSON.stringify(line?.detail)).not.toContain('Zz');

    // Saving again changes the same note; dropping an exercise retires it.
    const changed = await saveNote(
      db,
      actorOf(physio),
      { ...firstNote(visitId), pain: 5, exercises: firstNote(visitId).exercises.slice(0, 1) },
      now,
    );
    expect(changed).toMatchObject({ noteId: saved.noteId, created: false });
    const after = await db
      .select({ active: clientExercise.active })
      .from(clientExercise)
      .where(and(eq(clientExercise.clientId, clientId), eq(clientExercise.active, true)));
    expect(after).toHaveLength(1);
    // The wrong form for the visit is refused.
    await expect(
      saveNote(
        db,
        actorOf(physio),
        { kind: 'later', appointmentId: visitId, pain: 4, done: 'Zz', next: '' },
        now,
      ),
    ).rejects.toThrow('does not match');

    // Reading: the physio who gave the visit, not a colleague who has never seen the client.
    const sheet = await noteSheet(db, physio, visitId, now);
    expect(sheet).toMatchObject({ kind: 'first', canWrite: true, canFinish: true });
    expect(sheet?.note).toMatchObject({ pain: 5, body: { finding: 'Zz finding text' } });
    await expect(noteSheet(db, colleague, visitId, now)).rejects.toThrow(AccessDeniedError);
    await expect(clientCare(db, colleague, clientId, now)).rejects.toThrow(AccessDeniedError);
    const care = await clientCare(db, physio, clientId, now);
    expect(care?.notes).toHaveLength(1);
    expect(care?.notes[0]).toMatchObject({ pain: 5, mine: true, firstVisit: true });
    expect(care?.pain).toEqual([{ day: addDays(istDay(now), -1), pain: 5 }]);
    expect(care?.exercises).toHaveLength(1);

    const list = await myClients(db, physio, { query: 'Zz Care' }, now);
    expect(list.clients.map((item) => item.id)).toContain(clientId);
    const theirs = await myClients(db, colleague, { query: 'Zz Care' }, now);
    expect(theirs.clients.map((item) => item.id)).not.toContain(clientId);
  });

  it('"Save and finish" finishes the visit, and the next note can copy this one', async () => {
    const clientId = await newClient();
    const firstId = await newVisit(clientId, physio.staff.id, true);
    const secondId = await newVisit(clientId, physio.staff.id, false);

    const done = await saveNoteAndFinish(db, actorOf(physio), firstNote(firstId), now);
    expect(done.notFinished).toBeUndefined();
    const [visit] = await db
      .select({ status: appointment.status, finishedAt: appointment.finishedAt })
      .from(appointment)
      .where(eq(appointment.id, firstId));
    expect(visit?.status).toBe('done');
    expect(visit?.finishedAt).not.toBeNull();
    // Saving the finished visit's note again does not try to finish it twice.
    const again = await saveNoteAndFinish(db, actorOf(physio), firstNote(firstId), now);
    expect(again).toMatchObject({ created: false, visitStatus: 'done' });

    const sheet = await noteSheet(db, physio, secondId, now);
    expect(sheet).toMatchObject({
      kind: 'later',
      note: null,
      same: { pain: 7, done: '', next: 'Zz plan text' },
    });
    expect(sheet?.given).toHaveLength(2);
    const [other] = await db
      .select({ status: appointment.status })
      .from(appointment)
      .where(and(eq(appointment.clientId, clientId), ne(appointment.id, firstId)));
    expect(other?.status).toBe('in_session');
  });

  it('the front desk and marketing get no health data from any read', async () => {
    const clientId = await newClient();
    const empty = await newClient();
    const visitId = await newVisit(clientId, physio.staff.id, true);
    const made = await createLink(db, SYSTEM, { clientId, purpose: 'intake' }, now);
    const link = (await openLink(db, made.token, now)) as OpenLink;
    await saveIntake(db, { kind: 'client', clientId }, { link, form: FORM }, now);
    await saveNote(db, actorOf(physio), firstNote(visitId), now);

    for (const user of [frontDesk, marketing]) {
      await expect(clientCare(db, user, clientId, now)).rejects.toThrow(AccessDeniedError);
      await expect(noteSheet(db, user, visitId, now)).rejects.toThrow(AccessDeniedError);
      await expect(myDay(db, user, now)).rejects.toThrow(AccessDeniedError);
      await expect(myClients(db, user, {}, now)).rejects.toThrow(AccessDeniedError);
    }

    // The one thing the desk may know: filled in, yes or no.
    const status = await intakeStatus(db, frontDesk, [clientId, empty]);
    expect([...status.entries()]).toEqual([
      [clientId, true],
      [empty, false],
    ]);
    expect(JSON.stringify([...status.entries()])).not.toMatch(/Zz|pain|knee|Numbness|goal/);
    await expect(intakeStatus(db, marketing, [clientId])).rejects.toThrow(AccessDeniedError);

    // The same record, for the people who may read it.
    const care = await clientCare(db, physio, clientId, now);
    expect(care?.form).toMatchObject({
      pain: 6,
      warningSigns: ['Numbness or tingling'],
      lines: ['Lower back and left knee, pain 6 out of 10', 'For 3 to 6 weeks, worse with running'],
    });
    expect((await clientCare(db, owner, clientId, now))?.notes).toHaveLength(1);
  });
});
