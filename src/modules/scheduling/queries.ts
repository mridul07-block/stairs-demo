import 'server-only';
import { and, asc, desc, eq, gt, gte, inArray, lt, ne } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import {
  appointment,
  client,
  clientPackage,
  leave,
  payment,
  roster,
  service,
  slotHold,
  staff,
  staffService,
} from '@/db/schema';
import { dayRange, istDay, istMinutes, weekdayOf } from '@/lib/ist';
import { assertCan, inBranch, AccessDeniedError, type CurrentUser } from '@/modules/access';
import { cancelOutcome, creditsLeft, type Outcome } from '@/modules/packages';
import { getSettings } from '@/modules/settings';
import { freeStarts, spacedStarts, type Span } from './slots';
import { shownStatus, TONE_OF, type Shown, type Tone } from './status';

/** Reads for the calendar, the Today list and the booking form. */

export interface BoardVisit {
  id: string;
  staffId: string;
  staffName: string;
  clientId: string;
  clientName: string;
  serviceId: string;
  serviceName: string;
  tone: Tone;
  startMin: number;
  endMin: number;
  shown: Shown;
  firstVisit: boolean;
  /** Sessions of this service left in the package it is booked against, after this visit. */
  left: number | null;
  /** No package covers it and nothing has been paid yet: this is what to collect. */
  owesPaise: number;
}

export interface BoardPerson {
  id: string;
  name: string;
  title: string;
  tone: Tone;
  /** The service the "book" buttons in their column offer first. */
  serviceId: string;
  hours: Span[];
  visits: BoardVisit[];
  /** Free times worth offering in their column, in minutes since midnight. */
  free: number[];
}

export interface Board {
  day: string;
  isToday: boolean;
  /** Minutes since midnight now, when the day shown is today. */
  nowMin: number | null;
  fromHour: number;
  toHour: number;
  people: BoardPerson[];
  /** Rises whenever any visit in the branch changes. */
  version: number;
}

function assertBranch(user: CurrentUser, branchId: string): void {
  assertCan(user, 'calendar.view');
  if (!inBranch(user, branchId)) throw new AccessDeniedError('calendar.view');
}

/** The number that rises with every change to a visit in this branch. */
export async function liveVersion(db: Db | Tx, branchId: string): Promise<number> {
  const [row] = await db
    .select({ changeNo: appointment.changeNo })
    .from(appointment)
    .where(eq(appointment.branchId, branchId))
    .orderBy(desc(appointment.changeNo))
    .limit(1);
  return row?.changeNo ?? 0;
}

const TONE_ORDER: Tone[] = ['phy', 'str', 'mas', 'run'];

/** Everyone working at a branch on a day, with their visits and free times. */
export async function dayBoard(
  db: Db,
  user: CurrentUser,
  input: { branchId: string; day: string; onlyStaffId?: string },
  now = new Date(),
): Promise<Board> {
  assertBranch(user, input.branchId);
  const settings = await getSettings();
  const [from, to] = dayRange(input.day);
  const today = istDay(now);

  const visitRows = await db
    .select({
      id: appointment.id,
      staffId: appointment.staffId,
      clientId: appointment.clientId,
      clientName: client.fullName,
      serviceId: appointment.serviceId,
      serviceName: service.name,
      kind: service.kind,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
      status: appointment.status,
      source: appointment.source,
      firstVisit: appointment.firstVisit,
      clientPackageId: appointment.clientPackageId,
      pricePaise: appointment.pricePaise,
      createdAt: appointment.createdAt,
    })
    .from(appointment)
    .innerJoin(client, eq(client.id, appointment.clientId))
    .innerJoin(service, eq(service.id, appointment.serviceId))
    .where(
      and(
        eq(appointment.branchId, input.branchId),
        gte(appointment.startsAt, from),
        lt(appointment.startsAt, to),
        ne(appointment.status, 'cancelled'),
        input.onlyStaffId ? eq(appointment.staffId, input.onlyStaffId) : undefined,
      ),
    )
    .orderBy(asc(appointment.startsAt));

  const shifts = await db
    .select({
      staffId: roster.staffId,
      startMin: roster.startMin,
      endMin: roster.endMin,
      name: staff.fullName,
      title: staff.title,
    })
    .from(roster)
    .innerJoin(staff, eq(staff.id, roster.staffId))
    .where(
      and(
        eq(roster.branchId, input.branchId),
        eq(roster.weekday, weekdayOf(input.day)),
        eq(staff.active, true),
        input.onlyStaffId ? eq(roster.staffId, input.onlyStaffId) : undefined,
      ),
    )
    .orderBy(asc(roster.startMin));

  const staffIds = [
    ...new Set([...shifts.map((row) => row.staffId), ...visitRows.map((row) => row.staffId)]),
  ];
  if (staffIds.length === 0) {
    return {
      day: input.day,
      isToday: input.day === today,
      nowMin: input.day === today ? istMinutes(now) : null,
      fromHour: 9,
      toHour: 18,
      people: [],
      version: await liveVersion(db, input.branchId),
    };
  }

  const [names, gives, away, holds, paid, left, version] = await Promise.all([
    db
      .select({ id: staff.id, name: staff.fullName, title: staff.title })
      .from(staff)
      .where(inArray(staff.id, staffIds)),
    db
      .select({
        staffId: staffService.staffId,
        serviceId: service.id,
        kind: service.kind,
        durationMin: service.durationMin,
      })
      .from(staffService)
      .innerJoin(service, eq(service.id, staffService.serviceId))
      .where(and(inArray(staffService.staffId, staffIds), eq(service.bookable, true)))
      .orderBy(asc(service.sortOrder)),
    db
      .select({ staffId: leave.staffId, startsAt: leave.startsAt, endsAt: leave.endsAt })
      .from(leave)
      .where(and(inArray(leave.staffId, staffIds), lt(leave.startsAt, to), gt(leave.endsAt, from))),
    db
      .select({ staffId: slotHold.staffId, startsAt: slotHold.startsAt, endsAt: slotHold.endsAt })
      .from(slotHold)
      .where(
        and(
          inArray(slotHold.staffId, staffIds),
          lt(slotHold.startsAt, to),
          gt(slotHold.endsAt, from),
          gt(slotHold.expiresAt, now),
        ),
      ),
    visitRows.length === 0
      ? []
      : db
          .select({ appointmentId: payment.appointmentId })
          .from(payment)
          .where(
            inArray(
              payment.appointmentId,
              visitRows.map((row) => row.id),
            ),
          ),
    creditsLeft(
      db,
      visitRows.flatMap((row) => (row.clientPackageId ? [row.clientPackageId] : [])),
    ),
    liveVersion(db, input.branchId),
  ]);

  const paidIds = new Set(paid.map((row) => row.appointmentId));
  const staffName = new Map(names.map((row) => [row.id, row]));
  /** A span on this day's clock, cut to the day. */
  const span = (startsAt: Date, endsAt: Date): Span => ({
    startMin: startsAt.getTime() <= from.getTime() ? 0 : istMinutes(startsAt),
    endMin: endsAt.getTime() >= to.getTime() ? 1440 : istMinutes(endsAt),
  });

  const visits: BoardVisit[] = visitRows.map((row) => ({
    id: row.id,
    staffId: row.staffId,
    staffName: staffName.get(row.staffId)?.name ?? '',
    clientId: row.clientId,
    clientName: row.clientName,
    serviceId: row.serviceId,
    serviceName: row.serviceName,
    tone: TONE_OF[row.kind] ?? 'phy',
    ...span(row.startsAt, row.endsAt),
    shown: shownStatus(row, now),
    firstVisit: row.firstVisit,
    left: row.clientPackageId ? (left.get(`${row.clientPackageId} ${row.serviceId}`) ?? 0) : null,
    owesPaise:
      row.clientPackageId || paidIds.has(row.id) || row.status === 'no_show' ? 0 : row.pricePaise,
  }));

  const notBeforeMin = input.day === today ? istMinutes(now) : input.day < today ? 1440 : 0;
  const people: BoardPerson[] = staffIds.map((id) => {
    const first = gives.find((row) => row.staffId === id);
    const hours = shifts
      .filter((row) => row.staffId === id)
      .map((row) => ({ startMin: row.startMin, endMin: row.endMin }));
    const mine = visits.filter((visit) => visit.staffId === id);
    const busy = [
      ...mine,
      ...away.filter((row) => row.staffId === id).map((row) => span(row.startsAt, row.endsAt)),
      ...holds.filter((row) => row.staffId === id).map((row) => span(row.startsAt, row.endsAt)),
    ];
    const durationMin = first?.durationMin ?? 60;
    return {
      id,
      name: staffName.get(id)?.name ?? '',
      title: staffName.get(id)?.title ?? '',
      tone: TONE_OF[first?.kind ?? 'physio'] ?? 'phy',
      serviceId: first?.serviceId ?? '',
      hours,
      visits: mine,
      free: first
        ? spacedStarts(
            freeStarts({
              windows: hours,
              busy,
              durationMin,
              gridMin: settings['booking.grid_minutes'],
              notBeforeMin,
            }),
            durationMin,
          )
        : [],
    };
  });
  people.sort(
    (a, b) =>
      TONE_ORDER.indexOf(a.tone) - TONE_ORDER.indexOf(b.tone) ||
      (a.hours[0]?.startMin ?? 0) - (b.hours[0]?.startMin ?? 0) ||
      a.name.localeCompare(b.name),
  );

  const starts = [...people.flatMap((person) => person.hours), ...visits].map(
    (item) => item.startMin,
  );
  const ends = [...people.flatMap((person) => person.hours), ...visits].map((item) => item.endMin);
  return {
    day: input.day,
    isToday: input.day === today,
    nowMin: input.day === today ? istMinutes(now) : null,
    fromHour: Math.floor(Math.min(...starts, 9 * 60) / 60),
    toHour: Math.ceil(Math.max(...ends, 18 * 60) / 60),
    people,
    version,
  };
}

export interface FreeTimes {
  staffId: string;
  staffName: string;
  starts: number[];
}

/**
 * Who can give a service at a branch on a day, and when each is free. The same answer for the
 * desk's booking form and the WhatsApp form. `holder` is a person in the middle of the WhatsApp
 * form: the time they are keeping still counts as free for them.
 */
export async function freeTimes(
  db: Db | Tx,
  input: {
    branchId: string;
    serviceId: string;
    day: string;
    staffId?: string;
    holder?: string;
    /** Lets a visit being moved keep counting its own time as free. */
    ignoreAppointmentId?: string;
    /** Clients may not book a time that has begun; the desk may, for a walk-in. */
    notBefore?: Date;
  },
  now = new Date(),
): Promise<FreeTimes[]> {
  const settings = await getSettings();
  const [from, to] = dayRange(input.day);
  const today = istDay(now);
  if (input.day < today) return [];
  const [offered] = await db
    .select({ durationMin: service.durationMin })
    .from(service)
    .where(
      and(eq(service.id, input.serviceId), eq(service.bookable, true), eq(service.active, true)),
    )
    .limit(1);
  if (!offered) return [];

  const shifts = await db
    .select({
      staffId: roster.staffId,
      name: staff.fullName,
      startMin: roster.startMin,
      endMin: roster.endMin,
    })
    .from(roster)
    .innerJoin(staff, eq(staff.id, roster.staffId))
    .innerJoin(
      staffService,
      and(eq(staffService.staffId, roster.staffId), eq(staffService.serviceId, input.serviceId)),
    )
    .where(
      and(
        eq(roster.branchId, input.branchId),
        eq(roster.weekday, weekdayOf(input.day)),
        eq(staff.active, true),
        input.staffId ? eq(roster.staffId, input.staffId) : undefined,
      ),
    )
    .orderBy(asc(staff.fullName), asc(roster.startMin));
  const staffIds = [...new Set(shifts.map((row) => row.staffId))];
  if (staffIds.length === 0) return [];

  const [visits, away, holds] = await Promise.all([
    db
      .select({
        staffId: appointment.staffId,
        startsAt: appointment.startsAt,
        endsAt: appointment.endsAt,
      })
      .from(appointment)
      .where(
        and(
          inArray(appointment.staffId, staffIds),
          ne(appointment.status, 'cancelled'),
          lt(appointment.startsAt, to),
          gt(appointment.endsAt, from),
          input.ignoreAppointmentId ? ne(appointment.id, input.ignoreAppointmentId) : undefined,
        ),
      ),
    db
      .select({ staffId: leave.staffId, startsAt: leave.startsAt, endsAt: leave.endsAt })
      .from(leave)
      .where(and(inArray(leave.staffId, staffIds), lt(leave.startsAt, to), gt(leave.endsAt, from))),
    db
      .select({ staffId: slotHold.staffId, startsAt: slotHold.startsAt, endsAt: slotHold.endsAt })
      .from(slotHold)
      .where(
        and(
          inArray(slotHold.staffId, staffIds),
          lt(slotHold.startsAt, to),
          gt(slotHold.endsAt, from),
          gt(slotHold.expiresAt, now),
          input.holder ? ne(slotHold.holder, input.holder) : undefined,
        ),
      ),
  ]);
  const span = (row: { startsAt: Date; endsAt: Date }): Span => ({
    startMin: row.startsAt.getTime() <= from.getTime() ? 0 : istMinutes(row.startsAt),
    endMin: row.endsAt.getTime() >= to.getTime() ? 1440 : istMinutes(row.endsAt),
  });
  const notBefore = input.notBefore ?? now;
  const notBeforeMin = istDay(notBefore) === input.day ? istMinutes(notBefore) + 1 : 0;
  return staffIds.map((id) => ({
    staffId: id,
    staffName: shifts.find((row) => row.staffId === id)?.name ?? '',
    starts: freeStarts({
      windows: shifts.filter((row) => row.staffId === id),
      busy: [...visits, ...away, ...holds].filter((row) => row.staffId === id).map(span),
      durationMin: offered.durationMin,
      gridMin: settings['booking.grid_minutes'],
      notBeforeMin,
    }),
  }));
}

/** The services a person can be booked for, for the booking form. */
export async function bookableServices(db: Db | Tx, branchId: string) {
  const rows = await db
    .selectDistinct({
      id: service.id,
      name: service.name,
      kind: service.kind,
      pricePaise: service.pricePaise,
      durationMin: service.durationMin,
      sortOrder: service.sortOrder,
    })
    .from(service)
    .innerJoin(staffService, eq(staffService.serviceId, service.id))
    .innerJoin(roster, and(eq(roster.staffId, staffService.staffId), eq(roster.branchId, branchId)))
    .where(and(eq(service.bookable, true), eq(service.active, true)))
    .orderBy(asc(service.sortOrder));
  return rows.map((row) => ({ ...row, tone: TONE_OF[row.kind] ?? 'phy' }));
}

export interface VisitDetail extends BoardVisit {
  branchId: string;
  day: string;
  status: string;
  startsAt: Date;
  pricePaise: number;
  paidPaise: number;
  packageName: string | null;
  /** What cancelling or moving it now would bring. Null once it can no longer be changed. */
  change: Outcome | null;
}

/** One visit, for the side panel. Null when it does not exist or is not this person's to see. */
export async function visitDetail(
  db: Db,
  user: CurrentUser,
  appointmentId: string,
  now = new Date(),
): Promise<VisitDetail | null> {
  assertCan(user, 'calendar.view');
  const [row] = await db
    .select({
      id: appointment.id,
      branchId: appointment.branchId,
      staffId: appointment.staffId,
      staffName: staff.fullName,
      senior: staff.senior,
      clientId: appointment.clientId,
      clientName: client.fullName,
      serviceId: appointment.serviceId,
      serviceName: service.name,
      kind: service.kind,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
      status: appointment.status,
      source: appointment.source,
      firstVisit: appointment.firstVisit,
      clientPackageId: appointment.clientPackageId,
      packageName: clientPackage.name,
      pricePaise: appointment.pricePaise,
      createdAt: appointment.createdAt,
    })
    .from(appointment)
    .innerJoin(client, eq(client.id, appointment.clientId))
    .innerJoin(service, eq(service.id, appointment.serviceId))
    .innerJoin(staff, eq(staff.id, appointment.staffId))
    .leftJoin(clientPackage, eq(clientPackage.id, appointment.clientPackageId))
    .where(eq(appointment.id, appointmentId))
    .limit(1);
  if (!row || !inBranch(user, row.branchId)) return null;
  const [settings, paid, left] = await Promise.all([
    getSettings(),
    db
      .select({ amountPaise: payment.amountPaise })
      .from(payment)
      .where(eq(payment.appointmentId, row.id)),
    creditsLeft(db, row.clientPackageId ? [row.clientPackageId] : []),
  ]);
  const paidPaise = paid.reduce((sum, item) => sum + item.amountPaise, 0);
  const open = row.status === 'booked' || row.status === 'arrived';
  return {
    id: row.id,
    branchId: row.branchId,
    day: istDay(row.startsAt),
    staffId: row.staffId,
    staffName: row.staffName,
    clientId: row.clientId,
    clientName: row.clientName,
    serviceId: row.serviceId,
    serviceName: row.serviceName,
    tone: TONE_OF[row.kind] ?? 'phy',
    startMin: istMinutes(row.startsAt),
    endMin:
      istMinutes(row.startsAt) +
      Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / 60_000),
    startsAt: row.startsAt,
    status: row.status,
    shown: shownStatus(row, now),
    firstVisit: row.firstVisit,
    left: row.clientPackageId ? (left.get(`${row.clientPackageId} ${row.serviceId}`) ?? 0) : null,
    pricePaise: row.pricePaise,
    paidPaise,
    owesPaise:
      row.clientPackageId || row.status === 'cancelled' || row.status === 'no_show'
        ? 0
        : Math.max(0, row.pricePaise - paidPaise),
    packageName: row.packageName,
    change: open
      ? cancelOutcome({
          startsAt: row.startsAt,
          now,
          senior: row.senior,
          hasPackage: row.clientPackageId !== null,
          settings,
        })
      : null,
  };
}
