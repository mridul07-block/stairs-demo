import 'server-only';
import { z } from 'zod';
import { PG, pgCode, type Db } from '@/db';
import { client } from '@/db/schema';
import { UserError } from '@/lib/result';
import { assertActor, type Actor } from '@/modules/access';
import { audit } from '@/modules/audit';

export const newClientSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  /** Ten digits, or with the country code. Empty is fine: not everyone gives a number. */
  phone: z
    .string()
    .trim()
    .transform((value) => value.replace(/[\s-]/g, ''))
    .refine((value) => {
      if (value === '') return true;
      const digits = value.replace(/^\+/, '');
      if (!/^\d{8,15}$/.test(digits)) return false;
      // An Indian mobile: ten digits starting 6 to 9, with or without 91 in front.
      return value.startsWith('+') || /^[6-9]\d{9}$/.test(digits.replace(/^91(?=\d{10}$)/, ''));
    })
    .optional(),
  branchId: z.uuid(),
  need: z.string().trim().max(120).optional(),
});

/** Writes a phone number the one way the database keeps it: +91 and ten digits. */
export function normalPhone(value: string | undefined): string | null {
  if (!value) return null;
  if (value.startsWith('+')) return value;
  const digits = value.replace(/^91(?=\d{10}$)/, '');
  return `+91${digits}`;
}

export async function addClient(
  db: Db,
  actor: Actor,
  input: z.input<typeof newClientSchema>,
): Promise<{ id: string; fullName: string }> {
  const ask = newClientSchema.parse(input);
  assertActor(actor, 'clients.edit', { branchId: ask.branchId });
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(client)
        .values({
          fullName: ask.fullName,
          phone: normalPhone(ask.phone),
          homeBranchId: ask.branchId,
          need: ask.need ? ask.need : null,
          source: 'walk_in',
        })
        .returning({ id: client.id, fullName: client.fullName });
      if (!row) throw new UserError('The client could not be saved.');
      await audit(tx, actor, 'client.add', 'client', row.id);
      return row;
    });
  } catch (error) {
    if (pgCode(error) === PG.unique) {
      throw new UserError('A client with that phone number already exists.');
    }
    throw error;
  }
}
