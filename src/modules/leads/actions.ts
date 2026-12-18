'use server';

import { z } from 'zod';
import { appDb } from '@/db';
import type { Result } from '@/lib/result';
import { attempt } from '@/modules/access';
import { LOST_REASON_MAX, STAGE_LABEL, STAGES } from './rules';
import { handBackChat, loseLead, moveLead, reopenLead, takeOverChat } from './service';

const id = z.uuid();

/** Move a lead forward one or more stages by hand. */
export async function moveLeadAction(leadId: string, stage: string): Promise<Result> {
  return attempt(async (actor) => {
    const to = await moveLead(appDb(), actor, {
      leadId: id.parse(leadId),
      stage: z.enum(STAGES).parse(stage),
    });
    return `Moved to ${STAGE_LABEL[to]}.`;
  });
}

export async function loseLeadAction(leadId: string, reason: string): Promise<Result> {
  return attempt(async (actor) => {
    await loseLead(appDb(), actor, {
      leadId: id.parse(leadId),
      // Too short a reason is answered by the service, in words; only a runaway text stops here.
      reason: z
        .string()
        .max(LOST_REASON_MAX * 4)
        .parse(reason),
    });
    return 'Marked as lost.';
  });
}

export async function reopenLeadAction(leadId: string): Promise<Result> {
  return attempt(async (actor) => {
    const to = await reopenLead(appDb(), actor, { leadId: id.parse(leadId) });
    return `Reopened. It is back in ${STAGE_LABEL[to]}.`;
  });
}

export async function takeOverAction(leadId: string): Promise<Result> {
  return attempt(async (actor) => {
    await takeOverChat(appDb(), actor, { leadId: id.parse(leadId) });
    return 'You are answering this chat now. The assistant will stay quiet.';
  });
}

export async function handBackAction(leadId: string): Promise<Result> {
  return attempt(async (actor) => {
    await handBackChat(appDb(), actor, { leadId: id.parse(leadId) });
    return 'Handed back. The assistant answers this chat again.';
  });
}
