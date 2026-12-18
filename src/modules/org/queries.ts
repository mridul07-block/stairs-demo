import 'server-only';
import { asc, eq } from 'drizzle-orm';
import { cache } from 'react';
import { appDb } from '@/db';
import { branch } from '@/db/schema';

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
