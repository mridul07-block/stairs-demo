import 'server-only';
import { asc, eq, gt, sql } from 'drizzle-orm';
import { cache } from 'react';
import { appDb, type Db, type Tx } from '@/db';
import { branch, leave, roster, service, staff, staffBranch, staffService } from '@/db/schema';
import { assertCan, type CurrentUser, type Role } from '@/modules/access';
import type { Stretch } from './rules';

export interface Branch {
  id: string;
  slug: string;
  name: string;
}

/** Every open branch, in the order STAIRS lists them. Read once per request. */
export const listBranches = cache(async (): Promise<Branch[]> => {
  return appDb()
    .select({ id: branch.id, slug: branch.slug, name: branch.name })
    .from(branch)
    .where(eq(branch.active, true))
    .orderBy(asc(branch.sortOrder), asc(branch.name));
});

/*
 * Reads for the Settings screens. Only someone who may open Settings is given them; they cover
 * every branch, so they are not for the branch screens.
 */

export interface BranchDetail extends Branch {
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  active: boolean;
  /** Active people who work there. */
  people: number;
}

/** Every branch, open or not, with its public details. */
export async function branchDetails(db: Db | Tx, user: CurrentUser): Promise<BranchDetail[]> {
  assertCan(user, 'settings.view');
  const rows = await db
    .select({
      id: branch.id,
      slug: branch.slug,
      name: branch.name,
      address: branch.address,
      latitude: branch.latitude,
      longitude: branch.longitude,
      active: branch.active,
    })
    .from(branch)
    .orderBy(asc(branch.sortOrder), asc(branch.name));
  const counts = await db
    .select({ branchId: staffBranch.branchId, people: sql<number>`count(*)::int` })
    .from(staffBranch)
    .innerJoin(staff, eq(staff.id, staffBranch.staffId))
    .where(eq(staff.active, true))
    .groupBy(staffBranch.branchId);
  const people = new Map(counts.map((row) => [row.branchId, row.people]));
  return rows.map((row) => ({ ...row, people: people.get(row.id) ?? 0 }));
}

export interface ServiceDetail {
  id: string;
  name: string;
  kind: string;
  /** True for sessions booked with a person; false for plans that run by the calendar. */
  bookable: boolean;
  durationMin: number;
  /** What one is called: "session", "month" or "plan". */
  unit: string;
  pricePaise: number;
  active: boolean;
  /** Active people who give it. */
  people: number;
}

/** Every service with its length and the list price of one. */
export async function serviceDetails(db: Db | Tx, user: CurrentUser): Promise<ServiceDetail[]> {
  assertCan(user, 'settings.view');
  const rows = await db
    .select({
      id: service.id,
      name: service.name,
      kind: service.kind,
      bookable: service.bookable,
      durationMin: service.durationMin,
      unit: service.unit,
      pricePaise: service.pricePaise,
      active: service.active,
    })
    .from(service)
    .orderBy(asc(service.sortOrder), asc(service.name));
  const counts = await db
    .select({ serviceId: staffService.serviceId, people: sql<number>`count(*)::int` })
    .from(staffService)
    .innerJoin(staff, eq(staff.id, staffService.staffId))
    .where(eq(staff.active, true))
    .groupBy(staffService.serviceId);
  const people = new Map(counts.map((row) => [row.serviceId, row.people]));
  return rows.map((row) => ({ ...row, people: people.get(row.id) ?? 0 }));
}

export interface TeamPerson {
  id: string;
  fullName: string;
  title: string;
  role: Role;
  /** The senior consultant: a late cancellation with them costs the higher fee. */
  senior: boolean;
  active: boolean;
  /** True when they can sign in to the app. */
  hasLogin: boolean;
  branchIds: string[];
  serviceIds: string[];
}

/** Everyone on the team, switched off or not, with where they work and what they give. */
export async function teamPeople(db: Db | Tx, user: CurrentUser): Promise<TeamPerson[]> {
  assertCan(user, 'settings.view');
  const people = await db
    .select({
      id: staff.id,
      fullName: staff.fullName,
      title: staff.title,
      role: staff.role,
      senior: staff.senior,
      active: staff.active,
      authUserId: staff.authUserId,
    })
    .from(staff)
    .orderBy(asc(staff.fullName));
  const places = await db.select().from(staffBranch);
  const gives = await db.select().from(staffService);
  return people.map(({ authUserId, ...person }) => ({
    ...person,
    hasLogin: authUserId !== null,
    branchIds: places.filter((row) => row.staffId === person.id).map((row) => row.branchId),
    serviceIds: gives.filter((row) => row.staffId === person.id).map((row) => row.serviceId),
  }));
}

export interface TimeOff {
  id: string;
  staffId: string;
  startsAt: Date;
  endsAt: Date;
  reason: string | null;
  /** Only time off that has not begun can be removed; the rest stays on record. */
  canRemove: boolean;
}

export interface HoursBoard {
  /** Every stretch of weekly hours, by person. */
  hours: Map<string, Stretch[]>;
  /** Time off that has not ended yet, soonest first, by person. */
  timeOff: Map<string, TimeOff[]>;
}

/** Everyone's weekly hours and the time off still to come. */
export async function hoursBoard(
  db: Db | Tx,
  user: CurrentUser,
  now = new Date(),
): Promise<HoursBoard> {
  assertCan(user, 'settings.view');
  const stretches = await db
    .select({
      staffId: roster.staffId,
      branchId: roster.branchId,
      weekday: roster.weekday,
      startMin: roster.startMin,
      endMin: roster.endMin,
    })
    .from(roster)
    .orderBy(asc(roster.weekday), asc(roster.startMin));
  const away = await db
    .select()
    .from(leave)
    .where(gt(leave.endsAt, now))
    .orderBy(asc(leave.startsAt));
  const hours = new Map<string, Stretch[]>();
  for (const { staffId, ...stretch } of stretches) {
    hours.set(staffId, [...(hours.get(staffId) ?? []), stretch]);
  }
  const timeOff = new Map<string, TimeOff[]>();
  for (const row of away) {
    const item = { ...row, canRemove: row.startsAt.getTime() > now.getTime() };
    timeOff.set(row.staffId, [...(timeOff.get(row.staffId) ?? []), item]);
  }
  return { hours, timeOff };
}
