import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { appDb } from '@/db';
import { serverEnv } from '@/lib/env';
import { AuthNotConfiguredError, supabaseServer } from '@/lib/supabase/server';
import { can, homePath, type Action } from './permissions';
import { activeStaffById, staffByAuthUser, type StaffPerson } from './queries';
import type { Role } from './roles';
import { readViewAs, VIEW_AS_COOKIE } from './view-as';

export interface CurrentUser {
  /** The person signed in. Writes are recorded under this person, whoever is being shown. */
  actor: StaffPerson;
  /** The person whose access applies: the actor, or the one the owner is viewing as. */
  staff: StaffPerson;
  /** The role every permission check uses. */
  role: Role;
  viewingAs: boolean;
}

/**
 * Who is using the app on this request, or null: a valid session whose user is an active staff
 * member. An owner who chose "View as" gets that person's access instead, never more than their
 * own. Read once per request.
 */
export const currentUser = cache(async (): Promise<CurrentUser | null> => {
  let supabase: Awaited<ReturnType<typeof supabaseServer>>;
  try {
    supabase = await supabaseServer();
  } catch (error) {
    if (error instanceof AuthNotConfiguredError) return null;
    throw error;
  }
  const { data } = await supabase.auth.getClaims();
  const authUserId = data?.claims.sub;
  if (!authUserId) return null;
  const actor = await staffByAuthUser(appDb(), authUserId);
  if (!actor) return null;

  let shown = actor;
  if (can(actor.role, 'view_as.use')) {
    const jar = await cookies();
    const id = readViewAs(serverEnv().LINK_SECRET, actor.id, jar.get(VIEW_AS_COOKIE)?.value);
    const target = id ? await activeStaffById(appDb(), id) : null;
    // Only ever down: another owner is never a target.
    if (target && target.role !== 'owner') shown = target;
  }
  return { actor, staff: shown, role: shown.role, viewingAs: shown.id !== actor.id };
});

/** For every staff screen: the person using the app, or off to sign in. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await currentUser();
  if (!user) redirect('/sign-in');
  return user;
}

/** For a screen behind one permission: a role without it goes to its own first screen. */
export async function requireAction(action: Action): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user.role, action)) redirect(homePath(user.role));
  return user;
}

/** Thrown by reads and writes when the person may not do what was asked. */
export class AccessDeniedError extends Error {
  override name = 'AccessDeniedError';
  constructor(action: Action) {
    super(`Not allowed: ${action}`);
  }
}

/** For reads and writes inside modules: throws unless the person may do it. */
export function assertCan(user: CurrentUser, action: Action): void {
  if (!can(user.role, action)) throw new AccessDeniedError(action);
}
