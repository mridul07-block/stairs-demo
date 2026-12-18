import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import { branch, client, creditEntry, fee, packageType, payment, staff } from '@/db/schema';
import { localTestDb, removeTestClients } from '@/db/testing';
import { addDays, istDay } from '@/lib/ist';
import { UserError } from '@/lib/result';
import { AccessDeniedError } from '@/modules/access';
import { testActor, testUser } from '@/modules/access/testing';
import { clientList, clientPage } from '@/modules/clients';
import { priceList, saveType } from './catalogue';
import { walletOf } from './queries';
import { adjustSessions, sellPackage, takePayment, waiveFee } from './service';

/** Selling, paying, waiving and correcting, against the database on this PC. */
const local = localTestDb();

describe.skipIf(!local)('packages and money, against the database', () => {
  const db = local?.db as Db;
  const made: string[] = [];
  const today = istDay(new Date());
  let branchId = '';
  let otherBranchId = '';
  let managerId = '';
  let deskId = '';

  async function newClient(): Promise<string> {
    const [person] = await db
      .insert(client)
      .values({ fullName: `Zz Money ${String(made.length + 1)}`, homeBranchId: branchId })
      .returning({ id: client.id });
    if (!person) throw new Error('no client');
    made.push(person.id);
    return person.id;
  }

  /** A late fee on a cancelled visit, made directly so the test does not depend on booking. */
  async function newFee(clientId: string): Promise<string> {
    const [visit] = await db.execute<{ id: string }>(sql`
      insert into appointment (branch_id, staff_id, client_id, service_id, starts_at, ends_at,
                               status, cancelled_at, price_paise, source)
      select ${branchId}, ${managerId}, ${clientId}, s.id, now() + interval '400 days',
             now() + interval '400 days 1 hour', 'cancelled', now(), s.price_paise, 'desk'
        from service s where s.key = 'physio'
      returning id`);
    if (!visit) throw new Error('no visit');
    const [owed] = await db
      .insert(fee)
      .values({
        clientId,
        branchId,
        appointmentId: visit.id,
        kind: 'late_cancel',
        amountPaise: 60_000,
      })
      .returning({ id: fee.id });
    if (!owed) throw new Error('no fee');
    return owed.id;
  }

  beforeAll(async () => {
    const places = await db.select().from(branch);
    const here = places.find((place) => place.slug === 'whitefield');
    const there = places.find((place) => place.slug === 'ulsoor');
    const people = await db.select({ id: staff.id, role: staff.role }).from(staff);
    const manager = people.find((person) => person.role === 'branch_manager');
    const desk = people.find((person) => person.role === 'front_desk');
    if (!here || !there || !manager || !desk) {
      throw new Error('Fill the database first: pnpm demo:reset');
    }
    branchId = here.id;
    otherBranchId = there.id;
    managerId = manager.id;
    deskId = desk.id;
  });

  afterAll(async () => {
    await removeTestClients(db, made);
    await local?.close();
  });

  it('sells Fit2Run 3 months for ₹45,000 and puts five balances in the wallet', async () => {
    const clientId = await newClient();
    const [type] = await db
      .select()
      .from(packageType)
      .where(eq(packageType.name, 'Fit2Run all-inclusive, 3 months'));
    if (!type) throw new Error('no Fit2Run package');
    const desk = testActor('front_desk', [branchId], deskId);
    const sold = await sellPackage(db, desk, {
      clientId,
      packageTypeId: type.id,
      branchId,
      method: 'upi',
    });
    expect(sold.pricePaise).toBe(4_500_000);
    expect(sold.expiresOn).toBe(addDays(today, 92));
    const wallet = await walletOf(db, clientId, today);
    expect(wallet).toHaveLength(1);
    expect(wallet[0]?.lines).toHaveLength(5);
    expect(wallet[0]?.lines.map((line) => [line.left, line.total])).toEqual([
      [6, 6],
      [6, 6],
      [6, 6],
      [3, 3],
      [3, 3],
    ]);
    const paid = await db.select().from(payment).where(eq(payment.clientId, clientId));
    expect(paid.map((row) => [row.amountPaise, row.method, row.simulated])).toEqual([
      [4_500_000, 'upi', false],
    ]);
    const lines = await db
      .select()
      .from(creditEntry)
      .where(eq(creditEntry.clientPackageId, sold.id));
    expect(lines.every((line) => line.kind === 'grant' && line.actorStaffId === deskId)).toBe(true);
  });

  it('marks a payment-link sale as a demo payment', async () => {
    const clientId = await newClient();
    const [type] = await db
      .select()
      .from(packageType)
      .where(eq(packageType.name, '6 physiotherapy sessions'));
    if (!type) throw new Error('no package');
    const desk = testActor('front_desk', [branchId], deskId);
    await sellPackage(db, desk, { clientId, packageTypeId: type.id, branchId, method: 'link' });
    const [paid] = await db.select().from(payment).where(eq(payment.clientId, clientId));
    expect(paid?.simulated).toBe(true);
    expect(paid?.amountPaise).toBe(840_000);
  });

  it('refuses a sale at a branch the person does not work in, and by a physio', async () => {
    const clientId = await newClient();
    const [type] = await db.select().from(packageType).limit(1);
    if (!type) throw new Error('no package');
    const input = { clientId, packageTypeId: type.id, branchId, method: 'cash' as const };
    await expect(
      sellPackage(db, testActor('front_desk', [otherBranchId], deskId), input),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(
      sellPackage(db, testActor('physio', [branchId], deskId), input),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it('takes a fee once, for exactly what is owed', async () => {
    const clientId = await newClient();
    const feeId = await newFee(clientId);
    const desk = testActor('front_desk', [branchId], deskId);
    expect(await takePayment(db, desk, { feeId, method: 'cash' })).toBe(60_000);
    const [after] = await db.select().from(fee).where(eq(fee.id, feeId));
    expect(after?.status).toBe('paid');
    await expect(takePayment(db, desk, { feeId, method: 'cash' })).rejects.toBeInstanceOf(
      UserError,
    );
    const paid = await db.select().from(payment).where(eq(payment.feeId, feeId));
    expect(paid).toHaveLength(1);
  });

  it('lets only a manager waive a fee, and keeps the reason and the name', async () => {
    const clientId = await newClient();
    const feeId = await newFee(clientId);
    await expect(
      waiveFee(db, testActor('front_desk', [branchId], deskId), { feeId, reason: 'Was unwell' }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    const manager = testActor('branch_manager', [branchId], managerId);
    await expect(waiveFee(db, manager, { feeId, reason: 'x' })).rejects.toThrow();
    await waiveFee(db, manager, { feeId, reason: 'Was unwell, told us by phone' });
    const [after] = await db.select().from(fee).where(eq(fee.id, feeId));
    expect(after?.status).toBe('waived');
    expect(after?.waivedBy).toBe(managerId);
    expect(after?.waiveReason).toBe('Was unwell, told us by phone');
    await expect(
      takePayment(db, testActor('front_desk', [branchId], deskId), { feeId, method: 'upi' }),
    ).rejects.toBeInstanceOf(UserError);
  });

  it('gives a session back as a new line, and never below zero', async () => {
    const clientId = await newClient();
    const [type] = await db
      .select()
      .from(packageType)
      .where(eq(packageType.name, '6 physiotherapy sessions'));
    if (!type) throw new Error('no package');
    const desk = testActor('front_desk', [branchId], deskId);
    const sold = await sellPackage(db, desk, {
      clientId,
      packageTypeId: type.id,
      branchId,
      method: 'upi',
    });
    const [line] = (await walletOf(db, clientId, today))[0]?.lines ?? [];
    if (!line) throw new Error('no line');
    const change = {
      clientPackageId: sold.id,
      serviceId: line.serviceId,
      reason: 'No-show forgiven',
    };
    await expect(adjustSessions(db, desk, { ...change, delta: 1 })).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
    const manager = testActor('branch_manager', [branchId], managerId);
    await adjustSessions(db, manager, { ...change, delta: 1 });
    expect((await walletOf(db, clientId, today))[0]?.lines[0]?.left).toBe(7);
    await expect(adjustSessions(db, manager, { ...change, delta: -8 })).rejects.toBeInstanceOf(
      UserError,
    );
    const lines = await db
      .select()
      .from(creditEntry)
      .where(eq(creditEntry.clientPackageId, sold.id));
    const added = lines.find((entry) => entry.kind === 'adjust');
    expect(added?.reason).toBe('No-show forgiven');
    expect(added?.actorStaffId).toBe(managerId);
  });

  it('shows the client page to their own branch only, with the money they owe', async () => {
    const clientId = await newClient();
    await newFee(clientId);
    const page = await clientPage(db, testUser('front_desk', [branchId]), clientId);
    expect(page?.owesPaise).toBe(60_000);
    expect(page?.fees).toHaveLength(1);
    await expect(
      clientPage(db, testUser('front_desk', [otherBranchId]), clientId),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(clientPage(db, testUser('marketing'), clientId)).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
    await expect(clientPage(db, testUser('physio', [branchId]), clientId)).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
    const list = await clientList(db, testUser('front_desk', [branchId]), {
      branchId,
      filter: 'owing',
      query: 'Zz Money',
      today,
    });
    expect(list.rows.some((row) => row.id === clientId && row.owesPaise === 60_000)).toBe(true);
    await expect(
      clientList(db, testUser('front_desk', [otherBranchId]), { branchId, filter: 'all', today }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it('lets only the owner change the price list, and warns about their own prices', async () => {
    const list = await priceList(db);
    const six = list.find((type) => type.name === 'Fit2Run all-inclusive, 6 months');
    expect(six?.pricePaise).toBe(9_160_000);
    expect(six?.warning).toBe(
      'Costs ₹1,600 more than buying "Fit2Run all-inclusive, 3 months" twice',
    );
    const run = list.find((type) => type.name === 'Fit2Run running plan, 12 months');
    expect(run?.warning).toContain('No saving');
    const first = list[0];
    if (!first) throw new Error('no price list');
    await expect(
      saveType(db, testActor('branch_manager', [branchId], managerId), {
        id: first.id,
        name: first.name,
        validityDays: first.validityDays,
        active: true,
        lines: first.lines,
      }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });
});
