import 'server-only';
import type { Tx } from '@/db';
import { fee } from '@/db/schema';

/** A fee for a late cancellation or a no-show. One visit can carry one fee; a second is ignored. */
export async function addFee(
  tx: Tx,
  input: {
    clientId: string;
    branchId: string;
    appointmentId: string;
    kind: 'late_cancel' | 'no_show';
    amountPaise: number;
  },
): Promise<void> {
  if (input.amountPaise <= 0) return;
  await tx.insert(fee).values(input).onConflictDoNothing({ target: fee.appointmentId });
}
