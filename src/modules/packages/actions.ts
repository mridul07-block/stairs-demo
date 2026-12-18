'use server';

import { appDb } from '@/db';
import { dateLabel } from '@/lib/ist';
import { rupees } from '@/lib/money';
import type { Result } from '@/lib/result';
import { attempt } from '@/modules/access';
import { adjustSessions, sellPackage, takePayment, waiveFee } from './service';

export async function takePaymentAction(input: {
  appointmentId?: string;
  feeId?: string;
  method: string;
}): Promise<Result> {
  return attempt(async (actor) => {
    const amount = await takePayment(appDb(), actor, input as Parameters<typeof takePayment>[2]);
    return `${rupees(amount)} marked as received.`;
  });
}

export async function sellPackageAction(input: {
  clientId: string;
  packageTypeId: string;
  branchId: string;
  method: string;
}): Promise<Result> {
  return attempt(async (actor) => {
    const sold = await sellPackage(appDb(), actor, input as Parameters<typeof sellPackage>[2]);
    return `Sold "${sold.name}" for ${rupees(sold.pricePaise)}. Use before ${dateLabel(sold.expiresOn)}.`;
  });
}

export async function waiveFeeAction(feeId: string, reason: string): Promise<Result> {
  return attempt(async (actor) => {
    await waiveFee(appDb(), actor, { feeId, reason });
    return 'Fee waived. Your name and the reason are kept with it.';
  });
}

export async function adjustSessionsAction(input: {
  clientPackageId: string;
  serviceId: string;
  delta: number;
  reason: string;
}): Promise<Result> {
  return attempt(async (actor) => {
    await adjustSessions(appDb(), actor, input);
    return input.delta > 0 ? 'Session given back.' : 'Session removed.';
  });
}
