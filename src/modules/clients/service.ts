import 'server-only';
import { z } from 'zod';
import { PG, pgCode, type Db, type Tx } from '@/db';
import { eq, or } from 'drizzle-orm';
import { client, lead } from '@/db/schema';
import { UserError } from '@/lib/result';
import { assertActor, SYSTEM, type Actor } from '@/modules/access';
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

export const clientChangeSchema = newClientSchema.extend({ id: z.uuid() });

/** Changes a client's name, number, home branch or the one line on why they come. */
export async function updateClient(
  db: Db,
  actor: Actor,
  input: z.input<typeof clientChangeSchema>,
): Promise<void> {
  const parsed = clientChangeSchema.safeParse(input);
  if (!parsed.success) {
    throw new UserError('Check the name and the phone number: ten digits, or with +91.');
  }
  const ask = parsed.data;
  try {
    await db.transaction(async (tx) => {
      const [before] = await tx
        .select({ homeBranchId: client.homeBranchId })
        .from(client)
        .where(eq(client.id, ask.id))
        .limit(1)
        .for('update');
      if (!before) throw new UserError('That client could not be found.');
      // They must be allowed where the client is now, and where the client is being moved to.
      assertActor(actor, 'clients.edit', { branchId: before.homeBranchId });
      assertActor(actor, 'clients.edit', { branchId: ask.branchId });
      await tx
        .update(client)
        .set({
          fullName: ask.fullName,
          phone: normalPhone(ask.phone),
          homeBranchId: ask.branchId,
          need: ask.need ? ask.need : null,
        })
        .where(eq(client.id, ask.id));
      await audit(tx, actor, 'client.change', 'client', ask.id);
    });
  } catch (error) {
    if (pgCode(error) === PG.unique) {
      throw new UserError('Another client already has that phone number.');
    }
    throw error;
  }
}

/**
 * Someone who wrote to us books for the first time and becomes a client. The lead keeps where
 * they came from, so the client does too. If a client with the same WhatsApp ID or number is
 * already there, that client is used. Runs inside the caller's transaction.
 */
export async function enrolLead(
  tx: Tx,
  input: { leadId: string; fullName: string; branchId: string },
): Promise<string> {
  const fullName = z.string().trim().min(2).max(80).parse(input.fullName);
  const [asked] = await tx
    .select()
    .from(lead)
    .where(eq(lead.id, input.leadId))
    .limit(1)
    .for('update');
  if (!asked) throw new UserError('That enquiry could not be found.');
  if (asked.clientId) return asked.clientId;
  const phone = asked.phone && /^\+[1-9][0-9]{7,14}$/.test(asked.phone) ? asked.phone : null;
  const same = [
    ...(asked.waUserId ? [eq(client.waUserId, asked.waUserId)] : []),
    ...(phone ? [eq(client.phone, phone)] : []),
  ];
  const [known] =
    same.length > 0
      ? await tx
          .select({ id: client.id })
          .from(client)
          .where(or(...same))
          .limit(1)
      : [];
  let clientId = known?.id;
  if (!clientId) {
    const [made] = await tx
      .insert(client)
      .values({
        fullName,
        phone,
        waUserId: asked.waUserId,
        homeBranchId: input.branchId,
        source: asked.source,
      })
      .returning({ id: client.id });
    if (!made) throw new UserError('The client could not be saved.');
    clientId = made.id;
    await audit(tx, SYSTEM, 'client.add', 'client', clientId, { from: 'whatsapp' });
  }
  await tx
    .update(lead)
    .set({
      clientId,
      fullName,
      branchId: asked.branchId ?? input.branchId,
    })
    .where(eq(lead.id, asked.id));
  return clientId;
}
