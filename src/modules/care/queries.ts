import 'server-only';
import { and, asc, desc, eq, gt, gte, ilike, inArray, lt, ne, sql } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import {
  appointment,
  branch,
  client,
  clientExercise,
  exercise,
  intake,
  packageType,
  service,
  sessionNote,
  staff,
} from '@/db/schema';
import { dayRange, istDay, istMinutes } from '@/lib/ist';
import { AccessDeniedError, assertCan, inBranch, type CurrentUser } from '@/modules/access';
import type { OpenLink } from '@/modules/links';
import { creditsLeft, walletOf, walletsOf, type WalletPackage } from '@/modules/packages';
import { shownStatus, TONE_OF, type Shown, type Tone } from '@/modules/scheduling';
import {
  firstName,
  formSummary,
  painLine,
  readAnswers,
  readNoteBody,
  sameAsLast,
  sessionsLeft,
  visitTakesNote,
  writesThisNote,
  type IntakeAnswers,
  type LaterFill,
  type NoteBody,
  type PainPoint,
} from './rules';

/**
 * Reads of health data: form answers, session notes, pain scores, exercises. Every function that
 * takes a `user` checks `health.read` first, so the front desk and marketing get nothing from
 * here. The two functions that take a link instead serve the client their own page.
 */

const UPCOMING = ['booked', 'arrived', 'in_session'] as const;

function isClinician(user: CurrentUser): boolean {
  return user.role === 'physio' || user.role === 'coach';
}

/**
 * Throws unless this person may read this client's health data. A physio or coach: only someone
 * they have seen or are booked to see. A branch manager: clients of their branch, or seen there.
 */
export async function assertCares(db: Db | Tx, user: CurrentUser, clientId: string): Promise<void> {
  assertCan(user, 'health.read');
  if (user.role === 'owner') return;
  if (isClinician(user)) {
    const [own] = await db
      .select({ id: appointment.id })
      .from(appointment)
      .where(
        and(
          eq(appointment.clientId, clientId),
          eq(appointment.staffId, user.staff.id),
          ne(appointment.status, 'cancelled'),
        ),
      )
      .limit(1);
    if (!own) throw new AccessDeniedError('health.read');
    return;
  }
  const [person] = await db
    .select({ homeBranchId: client.homeBranchId })
    .from(client)
    .where(eq(client.id, clientId))
    .limit(1);
  if (person && inBranch(user, person.homeBranchId)) return;
  const branchIds = user.staff.branchIds;
  if (person && branchIds.length > 0) {
    const [seen] = await db
      .select({ id: appointment.id })
      .from(appointment)
      .where(and(eq(appointment.clientId, clientId), inArray(appointment.branchId, branchIds)))
      .limit(1);
    if (seen) return;
  }
  throw new AccessDeniedError('health.read');
}

/** The short form as staff with `health.read` see it. */
export interface FormView {
  day: string;
  answers: IntakeAnswers;
  pain: number | null;
  /** Short labels of the signs answered "yes". Any entry is shown before everything else. */
  warningSigns: string[];
  /** Two short lines: where and how much, then how long and what makes it worse. */
  lines: [string, string];
}

/** Each client's latest form. */
async function latestForms(
  db: Db | Tx,
  clientIds: readonly string[],
): Promise<Map<string, FormView>> {
  if (clientIds.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([intake.clientId], {
      clientId: intake.clientId,
      answers: intake.answers,
      pain: intake.pain,
      warningSigns: intake.warningSigns,
      submittedAt: intake.submittedAt,
    })
    .from(intake)
    .where(inArray(intake.clientId, [...clientIds]))
    .orderBy(intake.clientId, desc(intake.submittedAt));
  return new Map(
    rows.map((row) => {
      const answers = readAnswers(row.answers);
      return [
        row.clientId,
        {
          day: istDay(row.submittedAt),
          answers,
          pain: row.pain,
          warningSigns: row.warningSigns,
          lines: formSummary({ answers, pain: row.pain }),
        },
      ];
    }),
  );
}

export interface DayVisit {
  id: string;
  clientId: string;
  clientName: string;
  serviceName: string;
  tone: Tone;
  branchName: string;
  startMin: number;
  shown: Shown;
  firstVisit: boolean;
  /** Sessions of this service left in the package the visit is booked against. Null: none. */
  left: number | null;
  form: FormView | null;
  hasNote: boolean;
  /** False for a visit that did not happen, which takes no note. */
  takesNote: boolean;
}

/** The signed-in physio's or coach's own visits today, in time order. */
export async function myDay(
  db: Db | Tx,
  user: CurrentUser,
  now = new Date(),
): Promise<{ day: string; visits: DayVisit[] }> {
  assertCan(user, 'my_day.view');
  assertCan(user, 'health.read');
  const day = istDay(now);
  const [from, to] = dayRange(day);
  const rows = await db
    .select({
      id: appointment.id,
      clientId: appointment.clientId,
      clientName: client.fullName,
      serviceId: appointment.serviceId,
      serviceName: service.name,
      kind: service.kind,
      branchName: branch.name,
      startsAt: appointment.startsAt,
      status: appointment.status,
      source: appointment.source,
      firstVisit: appointment.firstVisit,
      clientPackageId: appointment.clientPackageId,
      createdAt: appointment.createdAt,
      noteId: sessionNote.id,
    })
    .from(appointment)
    .innerJoin(client, eq(client.id, appointment.clientId))
    .innerJoin(service, eq(service.id, appointment.serviceId))
    .innerJoin(branch, eq(branch.id, appointment.branchId))
    .leftJoin(sessionNote, eq(sessionNote.appointmentId, appointment.id))
    .where(
      and(
        eq(appointment.staffId, user.staff.id),
        gte(appointment.startsAt, from),
        lt(appointment.startsAt, to),
        ne(appointment.status, 'cancelled'),
      ),
    )
    .orderBy(asc(appointment.startsAt));
  const [left, forms] = await Promise.all([
    creditsLeft(
      db,
      rows.flatMap((row) => (row.clientPackageId ? [row.clientPackageId] : [])),
    ),
    latestForms(db, [...new Set(rows.map((row) => row.clientId))]),
  ]);
  return {
    day,
    visits: rows.map((row) => ({
      id: row.id,
      clientId: row.clientId,
      clientName: row.clientName,
      serviceName: row.serviceName,
      tone: TONE_OF[row.kind] ?? 'phy',
      branchName: row.branchName,
      startMin: istMinutes(row.startsAt),
      shown: shownStatus(row, now),
      firstVisit: row.firstVisit,
      left: row.clientPackageId ? (left.get(`${row.clientPackageId} ${row.serviceId}`) ?? 0) : null,
      form: forms.get(row.clientId) ?? null,
      hasNote: row.noteId !== null,
      takesNote: visitTakesNote(row, now),
    })),
  };
}

export interface NoteSheetData {
  visit: {
    id: string;
    clientId: string;
    clientName: string;
    serviceName: string;
    day: string;
    startMin: number;
    status: string;
  };
  /** Which of the two note forms this visit takes. */
  kind: 'first' | 'later';
  /** The note already written for this visit, if any. */
  note: { pain: number | null; body: NoteBody } | null;
  /** What "Same as last time" would fill in, from this person's previous note for the client. */
  same: LaterFill | null;
  form: FormView | null;
  /** The exercise list to pick from. */
  exercises: { id: string; name: string }[];
  /** The packages that can be suggested. */
  packageTypes: { id: string; name: string }[];
  /** What the client has been given so far. */
  given: { exerciseId: string; dose: string }[];
  /** False when the visit did not happen, or is not this person's to write up. */
  canWrite: boolean;
  /** True while the visit is still open, so "Save and finish" makes sense. */
  canFinish: boolean;
}

/**
 * Everything the note form needs for one visit, or null when the visit does not exist. A physio
 * or coach gets it only for their own visit; a manager only inside their branch.
 */
export async function noteSheet(
  db: Db | Tx,
  user: CurrentUser,
  appointmentId: string,
  now = new Date(),
): Promise<NoteSheetData | null> {
  assertCan(user, 'health.read');
  const [visit] = await db
    .select({
      id: appointment.id,
      branchId: appointment.branchId,
      staffId: appointment.staffId,
      clientId: appointment.clientId,
      clientName: client.fullName,
      serviceName: service.name,
      startsAt: appointment.startsAt,
      status: appointment.status,
      firstVisit: appointment.firstVisit,
    })
    .from(appointment)
    .innerJoin(client, eq(client.id, appointment.clientId))
    .innerJoin(service, eq(service.id, appointment.serviceId))
    .where(eq(appointment.id, appointmentId))
    .limit(1);
  if (!visit) return null;
  if (isClinician(user) ? visit.staffId !== user.staff.id : !inBranch(user, visit.branchId)) {
    throw new AccessDeniedError('health.read');
  }
  const [notes, previous, forms, exercises, packageTypes, given] = await Promise.all([
    db
      .select({
        pain: sessionNote.pain,
        body: sessionNote.body,
        firstVisit: sessionNote.firstVisit,
      })
      .from(sessionNote)
      .where(eq(sessionNote.appointmentId, visit.id))
      .limit(1),
    db
      .select({ pain: sessionNote.pain, body: sessionNote.body })
      .from(sessionNote)
      .innerJoin(appointment, eq(appointment.id, sessionNote.appointmentId))
      .where(
        and(
          eq(sessionNote.clientId, visit.clientId),
          eq(sessionNote.staffId, visit.staffId),
          lt(appointment.startsAt, visit.startsAt),
        ),
      )
      .orderBy(desc(appointment.startsAt))
      .limit(1),
    latestForms(db, [visit.clientId]),
    db
      .select({ id: exercise.id, name: exercise.name })
      .from(exercise)
      .where(eq(exercise.active, true))
      .orderBy(asc(exercise.sortOrder)),
    db
      .select({ id: packageType.id, name: packageType.name })
      .from(packageType)
      .where(eq(packageType.active, true))
      .orderBy(asc(packageType.sortOrder)),
    db
      .select({ exerciseId: clientExercise.exerciseId, dose: clientExercise.dose })
      .from(clientExercise)
      .where(and(eq(clientExercise.clientId, visit.clientId), eq(clientExercise.active, true)))
      .orderBy(asc(clientExercise.createdAt)),
  ]);
  const note = notes[0];
  return {
    visit: {
      id: visit.id,
      clientId: visit.clientId,
      clientName: visit.clientName,
      serviceName: visit.serviceName,
      day: istDay(visit.startsAt),
      startMin: istMinutes(visit.startsAt),
      status: visit.status,
    },
    kind: (note?.firstVisit ?? visit.firstVisit) ? 'first' : 'later',
    note: note ? { pain: note.pain, body: readNoteBody(note.body) } : null,
    same: sameAsLast(previous[0] ?? null),
    form: forms.get(visit.clientId) ?? null,
    exercises,
    packageTypes,
    given,
    canWrite:
      visitTakesNote(visit, now) &&
      writesThisNote({ role: user.role, staffId: user.staff.id }, visit.staffId),
    canFinish: UPCOMING.some((status) => status === visit.status),
  };
}

export interface MyClient {
  id: string;
  fullName: string;
  /** One line on why they come. Health data. */
  need: string | null;
  /** The next visit with this person that has not ended. */
  nextAt: Date | null;
  /** The last finished visit with this person. */
  lastAt: Date | null;
  /** Sessions they can still book, across packages usable today. Null: no package. */
  sessions: { left: number; total: number } | null;
}

/**
 * The clients this physio or coach has seen or is booked to see: those coming soonest first,
 * then those seen most recently. `total` counts everyone who matches, shown or not.
 */
export async function myClients(
  db: Db | Tx,
  user: CurrentUser,
  input: { query?: string; limit?: number } = {},
  now = new Date(),
): Promise<{ clients: MyClient[]; total: number }> {
  assertCan(user, 'my_clients.view');
  assertCan(user, 'health.read');
  const typed = (input.query ?? '').trim().replace(/[%_\\]/g, '');
  const mine = and(
    eq(appointment.staffId, user.staff.id),
    ne(appointment.status, 'cancelled'),
    typed ? ilike(client.fullName, `%${typed}%`) : undefined,
  );
  const asDate = (value: string | null) => (value === null ? null : new Date(value));
  const nextAt = sql`min(${appointment.startsAt}) filter (where ${gt(appointment.endsAt, now)} and ${inArray(appointment.status, UPCOMING)})`;
  const lastAt = sql`max(${appointment.startsAt}) filter (where ${eq(appointment.status, 'done')})`;
  const [rows, counted] = await Promise.all([
    db
      .select({
        id: client.id,
        fullName: client.fullName,
        need: client.need,
        nextAt: nextAt.mapWith(asDate),
        lastAt: lastAt.mapWith(asDate),
      })
      .from(appointment)
      .innerJoin(client, eq(client.id, appointment.clientId))
      .where(mine)
      .groupBy(client.id)
      .orderBy(sql`${nextAt} asc nulls last`, sql`${lastAt} desc nulls last`, asc(client.fullName))
      .limit(input.limit ?? 60),
    db
      .select({ total: sql<number>`count(distinct ${appointment.clientId})::int` })
      .from(appointment)
      .innerJoin(client, eq(client.id, appointment.clientId))
      .where(mine),
  ]);
  const wallets = await walletsOf(
    db,
    rows.map((row) => row.id),
    istDay(now),
  );
  return {
    clients: rows.map((row) => ({ ...row, sessions: sessionsLeft(wallets.get(row.id) ?? []) })),
    total: counted[0]?.total ?? 0,
  };
}

export interface ComingVisit {
  id: string;
  day: string;
  startMin: number;
  serviceName: string;
  staffName: string;
  branchName: string;
}

/** A client's visits that have not ended, soonest first. */
async function comingVisits(
  db: Db | Tx,
  clientId: string,
  now: Date,
  limit: number,
): Promise<ComingVisit[]> {
  const rows = await db
    .select({
      id: appointment.id,
      startsAt: appointment.startsAt,
      serviceName: service.name,
      staffName: staff.fullName,
      branchName: branch.name,
    })
    .from(appointment)
    .innerJoin(service, eq(service.id, appointment.serviceId))
    .innerJoin(staff, eq(staff.id, appointment.staffId))
    .innerJoin(branch, eq(branch.id, appointment.branchId))
    .where(
      and(
        eq(appointment.clientId, clientId),
        gt(appointment.endsAt, now),
        inArray(appointment.status, UPCOMING),
      ),
    )
    .orderBy(asc(appointment.startsAt))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    day: istDay(row.startsAt),
    startMin: istMinutes(row.startsAt),
    serviceName: row.serviceName,
    staffName: row.staffName,
    branchName: row.branchName,
  }));
}

export interface GivenExercise {
  id: string;
  name: string;
  how: string;
  dose: string;
}

async function givenExercises(db: Db | Tx, clientId: string): Promise<GivenExercise[]> {
  return db
    .select({
      id: clientExercise.id,
      name: exercise.name,
      how: exercise.how,
      dose: clientExercise.dose,
    })
    .from(clientExercise)
    .innerJoin(exercise, eq(exercise.id, clientExercise.exerciseId))
    .where(and(eq(clientExercise.clientId, clientId), eq(clientExercise.active, true)))
    .orderBy(asc(clientExercise.createdAt), asc(exercise.sortOrder));
}

/** Every note written for a client, newest visit first. */
async function notesOf(db: Db | Tx, clientId: string) {
  return db
    .select({
      id: sessionNote.id,
      appointmentId: sessionNote.appointmentId,
      at: appointment.startsAt,
      staffId: sessionNote.staffId,
      staffName: staff.fullName,
      serviceName: service.name,
      firstVisit: sessionNote.firstVisit,
      pain: sessionNote.pain,
      body: sessionNote.body,
    })
    .from(sessionNote)
    .innerJoin(appointment, eq(appointment.id, sessionNote.appointmentId))
    .innerJoin(staff, eq(staff.id, sessionNote.staffId))
    .innerJoin(service, eq(service.id, appointment.serviceId))
    .where(eq(sessionNote.clientId, clientId))
    .orderBy(desc(appointment.startsAt));
}

async function visitsDone(db: Db | Tx, clientId: string): Promise<number> {
  const [row] = await db
    .select({ done: sql<number>`count(*)::int` })
    .from(appointment)
    .where(and(eq(appointment.clientId, clientId), eq(appointment.status, 'done')));
  return row?.done ?? 0;
}

export interface CareNote {
  id: string;
  appointmentId: string;
  day: string;
  staffName: string;
  serviceName: string;
  firstVisit: boolean;
  pain: number | null;
  body: NoteBody;
  /** Written for a visit this person gave. */
  mine: boolean;
}

export interface ClientCare {
  client: { id: string; fullName: string; need: string | null };
  today: string;
  wallet: WalletPackage[];
  form: FormView | null;
  /** Newest visit first. */
  notes: CareNote[];
  /** Oldest first: one point for each visit whose note has a pain score. */
  pain: PainPoint[];
  exercises: GivenExercise[];
  nextVisits: ComingVisit[];
  visitsDone: number;
}

/**
 * One client's care record for staff: sessions, form answers, notes, pain line, exercises and
 * coming visits. Null when there is no such client. Throws for anyone who may not read it.
 */
export async function clientCare(
  db: Db | Tx,
  user: CurrentUser,
  clientId: string,
  now = new Date(),
): Promise<ClientCare | null> {
  await assertCares(db, user, clientId);
  const [person] = await db
    .select({ id: client.id, fullName: client.fullName, need: client.need })
    .from(client)
    .where(eq(client.id, clientId))
    .limit(1);
  if (!person) return null;
  const today = istDay(now);
  const [wallet, forms, notes, exercises, nextVisits, done] = await Promise.all([
    walletOf(db, clientId, today),
    latestForms(db, [clientId]),
    notesOf(db, clientId),
    givenExercises(db, clientId),
    comingVisits(db, clientId, now, 6),
    visitsDone(db, clientId),
  ]);
  return {
    client: person,
    today,
    wallet,
    form: forms.get(clientId) ?? null,
    notes: notes.map((note) => ({
      id: note.id,
      appointmentId: note.appointmentId,
      day: istDay(note.at),
      staffName: note.staffName,
      serviceName: note.serviceName,
      firstVisit: note.firstVisit,
      pain: note.pain,
      body: readNoteBody(note.body),
      mine: note.staffId === user.staff.id,
    })),
    pain: painLine(notes),
    exercises,
    nextVisits,
    visitsDone: done,
  };
}

/**
 * Who has filled in the short form: yes or no for each client asked about, and nothing else. No
 * answers, no pain score, no warning signs, so it is safe for the front desk.
 */
export async function intakeStatus(
  db: Db | Tx,
  user: CurrentUser,
  clientIds: readonly string[],
): Promise<Map<string, boolean>> {
  assertCan(user, 'visits.step');
  const ids = [...new Set(clientIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .selectDistinct({ clientId: intake.clientId })
    .from(intake)
    .where(inArray(intake.clientId, ids));
  const filled = new Set(rows.map((row) => row.clientId));
  return new Map(ids.map((id) => [id, filled.has(id)]));
}

/** What the short form's own page shows around the questions. */
export interface IntakeStart {
  firstName: string;
  nextVisit: ComingVisit | null;
}

/** For the client's own form page. Takes an opened form link, never a bare client id. */
export async function intakeStart(
  db: Db | Tx,
  link: OpenLink,
  now = new Date(),
): Promise<IntakeStart | null> {
  if (link.purpose !== 'intake') throw new AccessDeniedError('health.read');
  const [person] = await db
    .select({ fullName: client.fullName })
    .from(client)
    .where(eq(client.id, link.clientId))
    .limit(1);
  if (!person) return null;
  const [nextVisit] = await comingVisits(db, link.clientId, now, 1);
  return { firstName: firstName(person.fullName), nextVisit: nextVisit ?? null };
}

/** "My plan", as the client sees it. */
export interface ClientPlan {
  firstName: string;
  today: string;
  wallet: WalletPackage[];
  nextVisit: ComingVisit | null;
  exercises: GivenExercise[];
  pain: PainPoint[];
  visitsDone: number;
}

/** For the client's own plan page. Takes an opened plan link, never a bare client id. */
export async function planForLink(
  db: Db | Tx,
  link: OpenLink,
  now = new Date(),
): Promise<ClientPlan | null> {
  if (link.purpose !== 'plan') throw new AccessDeniedError('health.read');
  const [person] = await db
    .select({ fullName: client.fullName })
    .from(client)
    .where(eq(client.id, link.clientId))
    .limit(1);
  if (!person) return null;
  const today = istDay(now);
  const [wallet, coming, exercises, notes, done] = await Promise.all([
    walletOf(db, link.clientId, today),
    comingVisits(db, link.clientId, now, 1),
    givenExercises(db, link.clientId),
    notesOf(db, link.clientId),
    visitsDone(db, link.clientId),
  ]);
  return {
    firstName: firstName(person.fullName),
    today,
    wallet,
    nextVisit: coming[0] ?? null,
    exercises,
    pain: painLine(notes),
    visitsDone: done,
  };
}
