import 'server-only';
import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@/db';
import {
  appointment,
  client,
  clientPackage,
  fee,
  packageType,
  packageTypeItem,
  payment,
} from '@/db/schema';
import { addDays, isDay, istDay } from '@/lib/ist';
import { UserError } from '@/lib/result';
import { actorStaffId, assertActor, type Actor } from '@/modules/access';
import { audit } from '@/modules/audit';
import { leadReached } from '@/modules/leads';
import { adjustCredits, grantCredits } from './credits';
import { packagePrice } from './rules';

/** Selling packages, taking money, and letting people off fees. */

const method = z.enum(['upi', 'card', 'cash', 'link']);

export const saleSchema = z.object({
  clientId: z.uuid(),
  packageTypeId: z.uuid(),
  branchId: z.uuid(),
  method,
  /** The first day it can be used. Today unless said. */
  startsOn: z.string().refine(isDay).optional(),
});

export interface Sold {
  id: string;
  name: string;
  pricePaise: number;
  expiresOn: string;
}

/**
 * Sells a package: the package as sold (name and price are kept, whatever the price list says
 * later), one credit line per service in it, and the payment. A "link" payment is the demo's
 * stand-in for an online payment and is marked simulated.
 */
export async function sellPackage(
  db: Db,
  actor: Actor,
  input: z.input<typeof saleSchema>,
  now = new Date(),
): Promise<Sold> {
  const ask = saleSchema.parse(input);
  assertActor(actor, 'packages.sell', { branchId: ask.branchId });
  return db.transaction(async (tx) => {
    const [type] = await tx
      .select()
      .from(packageType)
      .where(and(eq(packageType.id, ask.packageTypeId), eq(packageType.active, true)))
      .limit(1);
    const [buyer] = await tx
      .select({ id: client.id })
      .from(client)
      .where(eq(client.id, ask.clientId))
      .limit(1);
    if (!type || !buyer) throw new UserError('That package or client could not be found.');
    const lines = await tx
      .select({
        serviceId: packageTypeItem.serviceId,
        quantity: packageTypeItem.quantity,
        linePricePaise: packageTypeItem.linePricePaise,
      })
      .from(packageTypeItem)
      .where(eq(packageTypeItem.packageTypeId, type.id))
      .orderBy(asc(packageTypeItem.serviceId));
    if (lines.length === 0) throw new UserError('That package has nothing in it yet.');
    const pricePaise = packagePrice(lines);
    const startsOn = ask.startsOn ?? istDay(now);
    const expiresOn = addDays(startsOn, type.validityDays);
    const [sold] = await tx
      .insert(clientPackage)
      .values({
        clientId: ask.clientId,
        packageTypeId: type.id,
        branchId: ask.branchId,
        name: type.name,
        pricePaise,
        soldBy: actorStaffId(actor),
        soldAt: now,
        startsOn,
        expiresOn,
      })
      .returning({ id: clientPackage.id });
    if (!sold) throw new UserError('The sale could not be saved.');
    await grantCredits(tx, {
      clientPackageId: sold.id,
      lines,
      actorStaffId: actorStaffId(actor),
    });
    if (pricePaise > 0) {
      await tx.insert(payment).values({
        clientId: ask.clientId,
        branchId: ask.branchId,
        clientPackageId: sold.id,
        amountPaise: pricePaise,
        method: ask.method,
        simulated: ask.method === 'link',
        receivedAt: now,
        receivedBy: actorStaffId(actor),
      });
    }
    await leadReached(tx, ask.clientId, 'bought');
    await audit(tx, actor, 'package.sell', 'client_package', sold.id, {
      name: type.name,
      pricePaise,
      method: ask.method,
    });
    return { id: sold.id, name: type.name, pricePaise, expiresOn };
  });
}

export const paymentSchema = z
  .object({
    appointmentId: z.uuid().optional(),
    feeId: z.uuid().optional(),
    method,
  })
  .refine((value) => (value.appointmentId ? 1 : 0) + (value.feeId ? 1 : 0) === 1);

/**
 * Records money received for one visit that no package covers, or for one fee. The amount is
 * what is still owed; nobody types it.
 */
export async function takePayment(
  db: Db,
  actor: Actor,
  input: z.input<typeof paymentSchema>,
  now = new Date(),
): Promise<number> {
  const ask = paymentSchema.parse(input);
  return db.transaction(async (tx) => {
    if (ask.feeId) {
      const [owed] = await tx
        .select()
        .from(fee)
        .where(eq(fee.id, ask.feeId))
        .limit(1)
        .for('update');
      if (!owed) throw new UserError('That fee could not be found.');
      assertActor(actor, 'payments.take', { branchId: owed.branchId });
      if (owed.status !== 'due') throw new UserError('That fee has already been settled.');
      await tx.insert(payment).values({
        clientId: owed.clientId,
        branchId: owed.branchId,
        feeId: owed.id,
        amountPaise: owed.amountPaise,
        method: ask.method,
        simulated: ask.method === 'link',
        receivedAt: now,
        receivedBy: actorStaffId(actor),
      });
      await tx.update(fee).set({ status: 'paid', settledAt: now }).where(eq(fee.id, owed.id));
      await audit(tx, actor, 'fee.pay', 'fee', owed.id, { amountPaise: owed.amountPaise });
      return owed.amountPaise;
    }
    const [visit] = await tx
      .select()
      .from(appointment)
      .where(eq(appointment.id, ask.appointmentId ?? ''))
      .limit(1)
      .for('update');
    if (!visit) throw new UserError('That visit could not be found.');
    assertActor(actor, 'payments.take', { branchId: visit.branchId });
    if (visit.clientPackageId) throw new UserError('That visit is covered by a package.');
    if (visit.status === 'cancelled') throw new UserError('That visit was cancelled.');
    const [paid] = await tx
      .select({ sum: sql<number>`coalesce(sum(${payment.amountPaise}), 0)::int` })
      .from(payment)
      .where(eq(payment.appointmentId, visit.id));
    const owes = visit.pricePaise - (paid?.sum ?? 0);
    if (owes <= 0) throw new UserError('That visit is already paid for.');
    await tx.insert(payment).values({
      clientId: visit.clientId,
      branchId: visit.branchId,
      appointmentId: visit.id,
      amountPaise: owes,
      method: ask.method,
      simulated: ask.method === 'link',
      receivedAt: now,
      receivedBy: actorStaffId(actor),
    });
    await audit(tx, actor, 'visit.pay', 'appointment', visit.id, { amountPaise: owes });
    return owes;
  });
}

const reason = z.string().trim().min(3).max(200);

/** A manager lets a client off a fee. The reason and the manager's name are kept. */
export async function waiveFee(
  db: Db,
  actor: Actor,
  input: { feeId: string; reason: string },
  now = new Date(),
): Promise<void> {
  const why = reason.parse(input.reason);
  if (actor.kind !== 'staff') throw new UserError('Only a manager can waive a fee.');
  await db.transaction(async (tx) => {
    const [owed] = await tx
      .select()
      .from(fee)
      .where(eq(fee.id, input.feeId))
      .limit(1)
      .for('update');
    if (!owed) throw new UserError('That fee could not be found.');
    assertActor(actor, 'fees.waive', { branchId: owed.branchId });
    if (owed.status !== 'due') throw new UserError('That fee has already been settled.');
    await tx
      .update(fee)
      .set({ status: 'waived', waivedBy: actor.user.actor.id, waiveReason: why, settledAt: now })
      .where(eq(fee.id, owed.id));
    await audit(tx, actor, 'fee.waive', 'fee', owed.id, {
      amountPaise: owed.amountPaise,
      reason: why,
    });
  });
}

/**
 * A manager gives a session back by hand, for example after a no-show they decide to forgive, or
 * takes one away to correct a mistake. Always with a reason.
 */
export async function adjustSessions(
  db: Db,
  actor: Actor,
  input: { clientPackageId: string; serviceId: string; delta: number; reason: string },
): Promise<void> {
  if (actor.kind !== 'staff') throw new UserError('Only a manager can change sessions by hand.');
  // Asked before anything else is looked at; the branch is checked again once the package is read.
  assertActor(actor, 'fees.waive');
  const why = reason.parse(input.reason);
  const delta = z.number().int().min(-50).max(50).parse(input.delta);
  if (delta === 0) return;
  await db.transaction(async (tx) => {
    const [bought] = await tx
      .select({ branchId: clientPackage.branchId })
      .from(clientPackage)
      .where(eq(clientPackage.id, input.clientPackageId))
      .limit(1)
      .for('no key update');
    if (!bought) throw new UserError('That package could not be found.');
    assertActor(actor, 'fees.waive', { branchId: bought.branchId });
    const [line] = await tx.execute<{ left: number; lines: number }>(
      sql`select coalesce(sum(delta), 0)::int as left, count(*)::int as lines from credit_entry
          where client_package_id = ${input.clientPackageId} and service_id = ${input.serviceId}`,
    );
    // A package only ever has lines for the services sold in it.
    if (!line || line.lines === 0)
      throw new UserError('That package has no sessions of that kind.');
    if (line.left + delta < 0) {
      throw new UserError('That would leave fewer than no sessions.');
    }
    await adjustCredits(tx, {
      clientPackageId: input.clientPackageId,
      serviceId: input.serviceId,
      delta,
      reason: why,
      actorStaffId: actor.user.actor.id,
    });
    await audit(tx, actor, 'package.adjust', 'client_package', input.clientPackageId, {
      serviceId: input.serviceId,
      delta,
      reason: why,
    });
  });
}
