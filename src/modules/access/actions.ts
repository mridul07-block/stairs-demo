'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { appDb } from '@/db';
import { serverEnv } from '@/lib/env';
import { authCookieOptions } from '@/lib/supabase/cookies';
import { AuthNotConfiguredError, supabaseServer } from '@/lib/supabase/server';
import { safeNextPath } from './next-path';
import { can, homePath } from './permissions';
import { activeStaffById, staffByAuthUser } from './queries';
import { currentUser } from './session';
import { signViewAs, VIEW_AS_COOKIE } from './view-as';

export interface SignInState {
  error?: string;
  email?: string;
}

const signInSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});

/** One message for every refusal, so it never says whether an email has a login. */
const REFUSED = 'That email and password do not match. Check both and try again.';

export async function signIn(_state: SignInState, form: FormData): Promise<SignInState> {
  const typed = form.get('email');
  const email = typeof typed === 'string' ? typed : '';
  const parsed = signInSchema.safeParse({ email, password: form.get('password') });
  if (!parsed.success) return { error: 'Enter your email and your password.', email };

  let supabase: Awaited<ReturnType<typeof supabaseServer>>;
  try {
    supabase = await supabaseServer();
  } catch (error) {
    if (error instanceof AuthNotConfiguredError) {
      return { error: 'Sign-in is not set up on this server yet.', email };
    }
    throw error;
  }
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: REFUSED, email };

  // A login with no active staff record gets no session.
  const person = await staffByAuthUser(appDb(), data.user.id);
  if (!person) {
    await supabase.auth.signOut({ scope: 'local' });
    return { error: REFUSED, email };
  }
  (await cookies()).delete(VIEW_AS_COOKIE);
  redirect(safeNextPath(form.get('next'), homePath(person.role)));
}

export async function signOut(): Promise<void> {
  try {
    const supabase = await supabaseServer();
    await supabase.auth.signOut({ scope: 'local' });
  } catch (error) {
    if (!(error instanceof AuthNotConfiguredError)) throw error;
  }
  (await cookies()).delete(VIEW_AS_COOKIE);
  redirect('/sign-in');
}

/** The owner starts seeing the app as another person. Anyone else: nothing happens. */
export async function viewAs(staffId: string): Promise<void> {
  const user = await currentUser();
  const id = z.uuid().safeParse(staffId);
  const secret = serverEnv().LINK_SECRET;
  if (!user || !can(user.actor.role, 'view_as.use') || !id.success || !secret) return;
  const target = await activeStaffById(appDb(), id.data);
  if (!target || target.role === 'owner') return;
  (await cookies()).set(VIEW_AS_COOKIE, signViewAs(secret, user.actor.id, target.id), {
    ...authCookieOptions,
  });
  redirect(homePath(target.role));
}

/** Back to the owner's own view, then on to the demo showcase, which shows the owner's screens. */
export async function stopViewingAsForDemo(): Promise<void> {
  (await cookies()).delete(VIEW_AS_COOKIE);
  redirect('/demo');
}

export async function stopViewingAs(): Promise<void> {
  const user = await currentUser();
  (await cookies()).delete(VIEW_AS_COOKIE);
  redirect(user ? homePath(user.actor.role) : '/sign-in');
}
