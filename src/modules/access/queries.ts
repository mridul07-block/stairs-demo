import 'server-only';
import { and, eq, isNotNull, ne } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { staff, staffBranch } from '@/db/schema';
import type { Role } from './roles';

/** A staff member as the access rules see them. */
export interface StaffPerson {
  id: string;
  fullName: string;
  role: Role;
  title: string;
  /** Where they work. Empty for the owner and marketing, who are not tied to branches. */
  branchIds: string[];
}

const columns = { id: staff.id, fullName: staff.fullName, role: staff.role, title: staff.title };

async function withBranches(
  db: Db | Tx,
  person: Omit<StaffPerson, 'branchIds'> | undefined,
): Promise<StaffPerson | null> {
  if (!person) return null;
  const rows = await db
    .select({ branchId: staffBranch.branchId })
    .from(staffBranch)
    .where(eq(staffBranch.staffId, person.id));
  return { ...person, branchIds: rows.map((row) => row.branchId) };
}

/** The active staff member behind a sign-in user, or null: no staff record means no access. */
export async function staffByAuthUser(
  db: Db | Tx,
  authUserId: string,
): Promise<StaffPerson | null> {
  const [person] = await db
    .select(columns)
    .from(staff)
    .where(and(eq(staff.authUserId, authUserId), eq(staff.active, true)))
    .limit(1);
  return withBranches(db, person);
}

export async function activeStaffById(db: Db | Tx, id: string): Promise<StaffPerson | null> {
  const [person] = await db
    .select(columns)
    .from(staff)
    .where(and(eq(staff.id, id), eq(staff.active, true)))
    .limit(1);
  return withBranches(db, person);
}

/** The people the owner can view the app as: everyone with a login who is not an owner. */
export async function viewAsChoices(db: Db | Tx): Promise<Omit<StaffPerson, 'branchIds'>[]> {
  return db
    .select(columns)
    .from(staff)
    .where(and(eq(staff.active, true), isNotNull(staff.authUserId), ne(staff.role, 'owner')))
    .orderBy(staff.role, staff.fullName);
}
