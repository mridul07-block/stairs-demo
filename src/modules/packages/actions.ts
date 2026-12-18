'use server';

import { appDb } from '@/db';
import { dateLabel, istDay } from '@/lib/ist';
import { rupees } from '@/lib/money';
import type { Result } from '@/lib/result';
import { assertCan, attempt } from '@/modules/access';
import { previewType, saveType, type TypeInput } from './catalogue';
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
  startsOn?: string;
}): Promise<Result> {
  return attempt(async (actor) => {
    const sold = await sellPackage(appDb(), actor, input as Parameters<typeof sellPackage>[2]);
    return `Sold "${sold.name}" for ${rupees(sold.pricePaise)}. Use before ${dateLabel(sold.expiresOn, istDay(new Date()))}.`;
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

/** The builder's running total and warning, while the owner types. Saves nothing. */
export async function previewTypeAction(
  input: Pick<TypeInput, 'id' | 'name' | 'family' | 'familySize' | 'lines'>,
): Promise<Result<{ pricePaise: number; warning: string | null }>> {
  return attempt(async (_actor, user) => {
    assertCan(user, 'catalogue.edit');
    return { data: await previewType(appDb(), input) };
  });
}

export async function saveTypeAction(input: TypeInput): Promise<Result> {
  return attempt(async (actor) => {
    await saveType(appDb(), actor, input);
    return input.id
      ? 'Package changed. Packages already sold stay as they were.'
      : 'Package added to the price list.';
  });
}
