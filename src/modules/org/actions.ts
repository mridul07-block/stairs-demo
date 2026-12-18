'use server';

import { cookies } from 'next/headers';
import { z } from 'zod';
import { currentUser } from '@/modules/access';
import { BRANCH_COOKIE, branchesFor } from './current-branch';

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
