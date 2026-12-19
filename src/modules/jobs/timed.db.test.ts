import { randomUUID } from 'node:crypto';
import { and, asc, eq, like, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import {
  branch,
  client,
  conversation,
  job,
  message,
  packageType,
  service,
  staff,
} from '@/db/schema';
import { localTestDb, removeTestChats } from '@/db/testing';
import { atIst, istDay } from '@/lib/ist';
import { testActor } from '@/modules/access/testing';
import { sellPackage } from '@/modules/packages';
import { nextSendTime, planTimed, runDue } from './timed';

/** The timed messages, planned and sent against the database on this PC. */
const local = localTestDb();
const PREFIX = 'SIM.jobtest.';

describe('when clients may be messaged', () => {
  const hours = { 'messages.from_hour': 8, 'messages.until_hour': 20 };
  it('sends now in the daytime and waits for morning at night', () => {
    const noon = atIst('2026-12-18', 12 * 60);
    expect(nextSendTime(noon, hours)).toBe(noon);
    expect(nextSendTime(atIst('2026-12-18', 22 * 60), hours)).toEqual(atIst('2026-12-19', 8 * 60));
    expect(nextSendTime(atIst('2026-12-18', 6 * 60), hours)).toEqual(atIst('2026-12-18', 8 * 60));
  });
});

describe.skipIf(!local)('timed messages, against the database', () => {
  const db = local?.db as Db;
  let clientId = '';
  let chatId = '';
  let visitId = '';
  // Noon tomorrow: daytime, so messages may go, and nothing booked for today gets in the way.
  const now = atIst(istDay(new Date(Date.now() + 86_400_000)), 12 * 60);

  beforeAll(async () => {
    const [place] = await db.select().from(branch).where(eq(branch.slug, 'whitefield'));
    const [desk] = await db.select().from(staff).where(eq(staff.role, 'front_desk')).limit(1);
    const [offered] = await db.select().from(service).where(eq(service.key, 'physio'));
    const [type] = await db
      .select()
      .from(packageType)
      .where(like(packageType.name, '6 physiotherapy%'))
      .limit(1);
    if (!place || !desk || !offered || !type) throw new Error('Fill the database first.');
    const [person] = await db
      .insert(client)
      .values({ fullName: 'Zz Timed Person', homeBranchId: place.id })
      .returning({ id: client.id });
    if (!person) throw new Error('no client');
    clientId = person.id;
    const [chat] = await db
      .insert(conversation)
      .values({ waUserId: `${PREFIX}${randomUUID()}`, clientId, displayName: 'Zz Timed Person' })
      .returning({ id: conversation.id });
    if (!chat) throw new Error('no chat');
    chatId = chat.id;
    await sellPackage(db, testActor('front_desk', [place.id], desk.id), {
      clientId,
      packageTypeId: type.id,
      branchId: place.id,
      method: 'cash',
    });
    // A visit 20 hours after "now", booked two days before it, so its reminder is due.
    const startsAt = new Date(now.getTime() + 20 * 3_600_000);
    // A physio with nothing booked in that hour, so the sample data cannot be in the way.
    const [physio] = await db.execute<{ id: string }>(/* sql */ `
      select s.id from staff s
      where s.role = 'physio' and not exists (
        select 1 from appointment a
        where a.staff_id = s.id and a.status <> 'cancelled'
          and tstzrange(a.starts_at, a.ends_at) &&
              tstzrange('${startsAt.toISOString()}', '${new Date(startsAt.getTime() + 3_600_000).toISOString()}')
      )
      limit 1`);
    const [visit] = await db.execute<{ id: string }>(/* sql */ `
      insert into appointment (branch_id, staff_id, client_id, service_id, starts_at, ends_at,
                               status, price_paise, source, created_at)
      values ('${place.id}', '${physio?.id ?? ''}', '${clientId}', '${offered.id}',
              '${startsAt.toISOString()}', '${new Date(startsAt.getTime() + 3_600_000).toISOString()}',
              'booked', ${String(offered.pricePaise)}, 'desk',
              '${new Date(now.getTime() - 48 * 3_600_000).toISOString()}')
      returning id`);
    visitId = visit?.id ?? '';
  });

  afterAll(async () => {
    await db.delete(job).where(sql`${job.payload}->>'clientId' = ${clientId}`);
    await removeTestChats(db, PREFIX);
    await local?.close();
  });

  it('queues a reminder once, however often it looks, and sends it once', async () => {
    await planTimed(db, now);
    await planTimed(db, now);
    const queued = await db
      .select()
      .from(job)
      .where(like(job.idempotencyKey, `reminder:${visitId}:%`));
    expect(queued).toHaveLength(1);

    await runDue(db, now, 200);
    await runDue(db, now, 200);
    const sent = await db
      .select()
      .from(message)
      .where(and(eq(message.conversationId, chatId), eq(message.direction, 'out')))
      .orderBy(asc(message.createdAt));
    const reminders = sent.filter((row) => row.body.includes('a reminder of your physiotherapy'));
    expect(reminders).toHaveLength(1);
    // Nobody wrote in this chat, so outside the 24 hours it goes as the approved template.
    expect(reminders[0]?.kind).toBe('template');
    expect(reminders[0]?.body).toContain('Hi Zz,');
    // A simulated chat is stored and never sent to Meta.
    expect(reminders[0]?.status).toBe('not_configured');
  });
});
