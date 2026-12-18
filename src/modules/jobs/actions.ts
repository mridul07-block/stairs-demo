'use server';

import { appDb } from '@/db';
import type { Result } from '@/lib/result';
import { assertCan, attempt } from '@/modules/access';
import { tick } from './timed';

/**
 * Does now what the schedule does every few minutes: queues what is due and sends it. Owner only:
 * with a real WhatsApp number connected this sends real messages, for every branch.
 */
export async function runScheduleAction(): Promise<Result> {
  return attempt(async (_actor, user) => {
    assertCan(user, 'settings.edit');
    const result = await tick(appDb());
    if (result.done === 0 && result.failed === 0) return 'Nothing was due to be sent.';
    return `${String(result.done)} sent${result.failed > 0 ? `, ${String(result.failed)} did not go and will be tried again` : ''}.`;
  });
}
