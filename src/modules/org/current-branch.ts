import 'server-only';
import { cookies } from 'next/headers';
import type { CurrentUser } from '@/modules/access';
import { listBranches, type Branch } from './queries';

export const BRANCH_COOKIE = 'stairs_branch';

/** People not tied to a branch (the owner, marketing) may look at any of them. */
export function pickBranches(all: Branch[], branchIds: string[], anyBranch: boolean): Branch[] {
  return anyBranch ? all : all.filter((item) => branchIds.includes(item.id));
}

/** The one to show: the one they chose if they may still see it, otherwise their first. */
export function pickCurrent(allowed: Branch[], chosenId: string | undefined): Branch | null {
  return allowed.find((item) => item.id === chosenId) ?? allowed[0] ?? null;
}

/** The branches this person may look at. */
export async function branchesFor(user: CurrentUser): Promise<Branch[]> {
  const anyBranch = user.role === 'owner' || user.role === 'marketing';
  return pickBranches(await listBranches(), user.staff.branchIds, anyBranch);
}

/** The branch the screens show for this person right now. */
export async function currentBranch(user: CurrentUser): Promise<Branch | null> {
  const chosen = (await cookies()).get(BRANCH_COOKIE)?.value;
  return pickCurrent(await branchesFor(user), chosen);
}
