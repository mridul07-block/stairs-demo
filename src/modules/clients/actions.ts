'use server';

import { z } from 'zod';
import { appDb } from '@/db';
import type { Result } from '@/lib/result';
import { assertCan, attempt, inBranch } from '@/modules/access';
import { findClients, type ClientHit } from './queries';
import { addClient, updateClient } from './service';

/** Names for the booking form, as someone types. */
export async function findClientsAction(query: string): Promise<Result<ClientHit[]>> {
  return attempt(async (_actor, user) => {
    assertCan(user, 'clients.view');
    return {
      data: await findClients(appDb(), {
        query: z.string().max(80).parse(query),
        needFor: (branchId) => inBranch(user, branchId),
      }),
    };
  });
}

export async function addClientAction(input: {
  fullName: string;
  phone?: string;
  branchId: string;
  need?: string;
}): Promise<Result<{ id: string; fullName: string }>> {
  return attempt(async (actor) => {
    const made = await addClient(appDb(), actor, input);
    return { message: `${made.fullName} is added.`, data: made };
  });
}

export async function updateClientAction(input: {
  id: string;
  fullName: string;
  phone?: string;
  branchId: string;
  need?: string;
}): Promise<Result> {
  return attempt(async (actor) => {
    await updateClient(appDb(), actor, input);
    return 'Saved.';
  });
}
