import { z } from 'zod';
import { appDb } from '@/db';
import { can, currentUser, inBranch } from '@/modules/access';
import { liveVersion } from '@/modules/scheduling';

export const dynamic = 'force-dynamic';

/** "Has anything changed in this branch?" for open calendars. Answers with one number. */
export async function GET(request: Request) {
  const user = await currentUser();
  const branchId = z.uuid().safeParse(new URL(request.url).searchParams.get('branch'));
  if (!user || !branchId.success) return Response.json({ error: 'not allowed' }, { status: 401 });
  if (!can(user.role, 'calendar.view') || !inBranch(user, branchId.data)) {
    return Response.json({ error: 'not allowed' }, { status: 403 });
  }
  return Response.json(
    { version: await liveVersion(appDb(), branchId.data) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
