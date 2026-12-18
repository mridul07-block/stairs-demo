'use server';

import { cookies } from 'next/headers';
import { z } from 'zod';
import { appDb } from '@/db';
import { paiseFromTyped, rupees } from '@/lib/money';
import type { Result } from '@/lib/result';
import { attempt, currentUser } from '@/modules/access';
import { BRANCH_COOKIE, branchesFor } from './current-branch';
import { timeToMin } from './rules';
import {
  addLeave,
  addPerson,
  removeLeave,
  saveBranch,
  saveHours,
  savePerson,
  saveService,
} from './service';

/** Remember which branch this person is looking at. Only one of their own is accepted. */
export async function chooseBranch(branchId: string): Promise<void> {
  const user = await currentUser();
  const id = z.uuid().safeParse(branchId);
  if (!user || !id.success) return;
  const allowed = await branchesFor(user);
  if (!allowed.some((item) => item.id === id.data)) return;
  (await cookies()).set(BRANCH_COOKIE, id.data, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 180,
  });
}

/*
 * The Settings screens. Boxes arrive as the person typed them: rupees, clock times and map
 * numbers are text here and are turned into what the database keeps before they are checked.
 */

/** A typed number, or NaN so the check refuses it. Empty is "nothing". */
function typedNumber(typed: string): number | null {
  const clean = typed.trim();
  if (clean === '') return null;
  // Only digits, one point and a leading minus: Number() alone would also take "1e3" or "0x10".
  return /^-?[\d.]+$/.test(clean) ? Number(clean) : Number.NaN;
}

export async function saveBranchAction(input: {
  id: string;
  name: string;
  address: string;
  latitude: string;
  longitude: string;
}): Promise<Result> {
  return attempt(async (actor) => {
    const saved = await saveBranch(appDb(), actor, {
      id: input.id,
      name: input.name,
      address: input.address,
      latitude: typedNumber(input.latitude),
      longitude: typedNumber(input.longitude),
    });
    return `${saved.name} saved.`;
  });
}

export async function saveServiceAction(input: {
  id: string;
  /** Rupees, as typed. */
  price: string;
  /** Minutes, as typed. */
  minutes: string;
}): Promise<Result> {
  return attempt(async (actor) => {
    const saved = await saveService(appDb(), actor, {
      id: input.id,
      pricePaise: paiseFromTyped(input.price) ?? Number.NaN,
      durationMin: typedNumber(input.minutes) ?? Number.NaN,
    });
    const length = saved.bookable ? ` and lasts ${String(saved.durationMin)} minutes` : '';
    return `${saved.name} now costs ${rupees(saved.pricePaise)}${length}. Visits already booked stay as they were.`;
  });
}

export async function addPersonAction(input: {
  fullName: string;
  role: string;
  title: string;
  branchIds: string[];
  serviceIds: string[];
}): Promise<Result> {
  return attempt(async (actor) => {
    const made = await addPerson(appDb(), actor, input as Parameters<typeof addPerson>[2]);
    return `${made.fullName} added. Give them weekly hours under "Hours and leave" so they appear in the calendar.`;
  });
}

export async function savePersonAction(input: {
  id: string;
  title: string;
  branchIds: string[];
  serviceIds: string[];
  active: boolean;
}): Promise<Result> {
  return attempt(async (actor) => {
    const saved = await savePerson(appDb(), actor, input);
    return saved.active
      ? `${saved.fullName} saved.`
      : `${saved.fullName} is switched off. Nothing new can be booked with them, and their past visits stay.`;
  });
}

export async function saveHoursAction(input: {
  staffId: string;
  /** Clock times as the time boxes hold them, for example "09:30". */
  hours: { branchId: string; weekday: number; from: string; to: string }[];
}): Promise<Result> {
  return attempt(async (actor) => {
    const saved = await saveHours(appDb(), actor, {
      staffId: input.staffId,
      hours: input.hours.map((stretch) => ({
        branchId: stretch.branchId,
        weekday: stretch.weekday,
        startMin: timeToMin(stretch.from) ?? Number.NaN,
        endMin: timeToMin(stretch.to) ?? Number.NaN,
      })),
    });
    return saved.stretches === 0
      ? `${saved.fullName} now has no weekly hours, so no times are offered with them.`
      : `Weekly hours saved for ${saved.fullName}. The calendar and the booking forms use them from now.`;
  });
}

export async function addLeaveAction(input: {
  staffId: string;
  firstDay: string;
  lastDay: string;
  /** Clock times for part of a day; both empty for whole days. */
  from: string;
  to: string;
  reason: string;
}): Promise<Result> {
  return attempt(async (actor) => {
    const partDay = input.from !== '' || input.to !== '';
    const added = await addLeave(appDb(), actor, {
      staffId: input.staffId,
      firstDay: input.firstDay,
      lastDay: input.lastDay,
      fromMin: partDay ? (timeToMin(input.from) ?? Number.NaN) : undefined,
      toMin: partDay ? (timeToMin(input.to) ?? Number.NaN) : undefined,
      reason: input.reason,
    });
    return `Time off added for ${added.fullName}: ${added.words}. Those times are no longer offered.`;
  });
}

export async function removeLeaveAction(leaveId: string): Promise<Result> {
  return attempt(async (actor) => {
    const removed = await removeLeave(appDb(), actor, { leaveId });
    return `Time off removed. ${removed.fullName} can be booked again for ${removed.words}.`;
  });
}
