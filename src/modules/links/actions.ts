'use server';

import { z } from 'zod';
import { appDb } from '@/db';
import type { Result } from '@/lib/result';
import { attempt } from '@/modules/access';
import { createLink } from './service';
import { shareLink, type SharedLink } from './share';

/**
 * For the front desk's "Show QR" and "Open form on tablet": a fresh link to the short form for
 * one client. Allowed for anyone who may check a visit in.
 */
export async function intakeLinkAction(clientId: string): Promise<Result<SharedLink>> {
  return attempt(async (actor) => {
    const id = z.uuid().parse(clientId);
    const link = await appDb().transaction((tx) =>
      createLink(tx, actor, { clientId: id, purpose: 'intake' }),
    );
    return { data: await shareLink(link.path) };
  });
}
