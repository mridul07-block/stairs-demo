import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import {
  appointment,
  branch,
  client,
  conversation,
  flowSession,
  lead,
  message,
  service,
  staff,
} from '@/db/schema';
import { localTestDb, removeTestChats } from '@/db/testing';
import { UserError } from '@/lib/result';
import { AccessDeniedError } from '@/modules/access';
import { testActor, testUser } from '@/modules/access/testing';
import { receive, replyAsStaff } from './chat';
import { formExchange, type FormAnswer, type Option } from './forms';
import type { InboundContent, InboundMessage } from './inbound';
import { SIM } from './people';
import { assertPhoneReach, phoneChat, sendNow } from './phone';
import { OWNER_SIM } from './timed';

/**
 * A whole WhatsApp conversation against the database on this PC: a stranger from an ad answers
 * the four questions, books in the form, then moves and cancels. Nothing is sent to Meta, because
 * every chat here is a simulated one.
 */
const local = localTestDb();

describe.skipIf(!local)('the WhatsApp assistant, against the database', () => {
  const db = local?.db as Db;
  let count = 0;
  let whitefield = '';
  let physio = '';
  let deskId = '';

  function sender(): string {
    return `${SIM}test.${randomUUID()}`;
  }

  function inbound(waUserId: string, content: InboundContent, name = 'Zz Chat'): InboundMessage {
    count += 1;
    const waMessageId = `wamid.test.${randomUUID()}`;
    return {
      kind: 'message',
      key: `msg:${waMessageId}`,
      waMessageId,
      from: { waUserId, name },
      at: new Date(),
      content,
    };
  }

  const text = (body: string): InboundContent => ({ type: 'text', text: body });
  const press = (id: string): InboundContent => ({ type: 'list', id, title: id });

  async function chatOf(waUserId: string) {
    const [chat] = await db.select().from(conversation).where(eq(conversation.waUserId, waUserId));
    if (!chat) throw new Error('no chat');
    return chat;
  }

  async function said(chatId: string) {
    return db
      .select()
      .from(message)
      .where(and(eq(message.conversationId, chatId), eq(message.direction, 'out')))
      .orderBy(asc(message.createdAt));
  }

  async function lastToken(chatId: string): Promise<string> {
    const sessions = await db
      .select()
      .from(flowSession)
      .where(eq(flowSession.conversationId, chatId))
      .orderBy(asc(flowSession.createdAt));
    const token = sessions.at(-1)?.token;
    if (!token) throw new Error('no form was opened');
    return token;
  }

  function shown(answer: FormAnswer) {
    if (!answer.ok) throw new Error('the form refused');
    return answer;
  }

  /** Walks the day picker forward until a day has a free time, then picks its last time. */
  async function pickTime(token: string, first: FormAnswer) {
    let step = shown(first);
    expect(step.screen).toBe('WHEN');
    const days = step.data.days as Option[];
    for (const day of days.slice(1)) {
      if ((step.data.times as Option[]).length > 0 && step.data.day !== days[0]?.id) break;
      step = shown(
        await formExchange(db, {
          token,
          action: 'data_exchange',
          screen: 'WHEN',
          data: { trigger: 'day', day: day.id },
        }),
      );
    }
    const time = (step.data.times as Option[]).at(-1);
    if (!time) throw new Error('no free time on any day');
    const who = shown(
      await formExchange(db, {
        token,
        action: 'data_exchange',
        screen: 'WHEN',
        data: { day: step.data.day, time: time.id },
      }),
    );
    expect(who.screen).toBe('WHO');
    return shown(
      await formExchange(db, {
        token,
        action: 'data_exchange',
        screen: 'WHO',
        data: { person: who.data.person },
      }),
    );
  }

  beforeAll(async () => {
    const places = await db.select().from(branch);
    const [offered] = await db.select().from(service).where(eq(service.key, 'physio'));
    const [desk] = await db.select().from(staff).where(eq(staff.role, 'front_desk')).limit(1);
    const here = places.find((place) => place.slug === 'whitefield');
    if (!here || !offered || !desk) throw new Error('Fill the database first: pnpm demo:reset');
    whitefield = here.id;
    physio = offered.id;
    deskId = desk.id;
  });

  afterAll(async () => {
    await removeTestChats(db, `${SIM}test.`);
    await local?.close();
    expect(count).toBeGreaterThan(0);
  });

  it('takes a stranger from an ad through the questions to a booked first visit', async () => {
    const from = sender();
    const hello = inbound(from, text('Hi, I saw your ad (ref: KNEE)'));
    const first = await receive(db, hello);
    expect(first?.replies).toBeGreaterThan(0);

    // Meta sometimes delivers a message twice. The second copy changes nothing.
    expect(await receive(db, hello)).toBeNull();

    const chat = await chatOf(from);
    expect(chat.clientId).toBeNull();
    const [asked] = await db
      .select()
      .from(lead)
      .where(eq(lead.id, chat.leadId ?? ''));
    expect(asked?.source).toBe('meta_ad');
    expect(asked?.simulated).toBe(true);
    expect(asked?.adId).not.toBeNull();
    expect(asked?.firstReplyAt).not.toBeNull();

    await receive(db, inbound(from, press('q.wants.physio')));
    await receive(db, inbound(from, press('q.branch.whitefield')));
    await receive(db, inbound(from, press('q.soon.this_week')));
    await receive(db, inbound(from, press('q.before.no')));

    const [answered] = await db
      .select()
      .from(lead)
      .where(eq(lead.id, chat.leadId ?? ''));
    expect(answered?.wants).toBe('Physiotherapy');
    expect(answered?.branchId).toBe(whitefield);
    expect(answered?.beenBefore).toBe(false);
    expect(answered?.stage).toBe('qualified');

    const replies = await said(chat.id);
    // A simulated chat is stored and never sent.
    expect(replies.every((row) => row.status === 'not_configured')).toBe(true);
    expect(replies.at(-1)?.kind).toBe('form');

    const token = await lastToken(chat.id);
    const what = shown(await formExchange(db, { token, action: 'INIT' }));
    expect(what.screen).toBe('WHAT');
    expect(what.data.ask_name).toBe(true);
    expect(what.data.branch).toBe(whitefield);

    const noName = shown(
      await formExchange(db, {
        token,
        action: 'data_exchange',
        screen: 'WHAT',
        data: { branch: whitefield, service: physio, name: '' },
      }),
    );
    expect(noName.screen).toBe('WHAT');
    expect(noName.data.has_error).toBe(true);

    const confirm = await pickTime(
      token,
      await formExchange(db, {
        token,
        action: 'data_exchange',
        screen: 'WHAT',
        data: { branch: whitefield, service: physio, name: 'Zz Chat Person' },
      }),
    );
    expect(confirm.screen).toBe('CONFIRM');
    expect(String(confirm.data.pay)).toContain('paid at the clinic');

    const done = shown(
      await formExchange(db, { token, action: 'data_exchange', screen: 'CONFIRM', data: {} }),
    );
    expect(done.done).toBe(true);
    // A finished form cannot be used again, so a second press cannot book twice.
    expect((await formExchange(db, { token, action: 'data_exchange', screen: 'CONFIRM' })).ok).toBe(
      false,
    );

    const after = await chatOf(from);
    expect(after.clientId).not.toBeNull();
    const [person] = await db
      .select()
      .from(client)
      .where(eq(client.id, after.clientId ?? ''));
    expect(person?.fullName).toBe('Zz Chat Person');
    expect(person?.source).toBe('meta_ad');
    const visits = await db
      .select()
      .from(appointment)
      .where(eq(appointment.clientId, after.clientId ?? ''));
    expect(visits).toHaveLength(1);
    expect(visits[0]?.source).toBe('whatsapp');
    expect(visits[0]?.status).toBe('booked');
    const [moved] = await db
      .select()
      .from(lead)
      .where(eq(lead.id, chat.leadId ?? ''));
    expect(moved?.stage).toBe('booked');
    expect(moved?.clientId).toBe(after.clientId);

    const tail = (await said(chat.id)).slice(-3);
    expect(tail[0]?.body).toContain('Booked: physiotherapy at Whitefield');
    expect(tail[1]?.kind).toBe('location');
    expect(tail[2]?.body).toContain('/p/');
  });

  it('lets a client move a visit and then cancel it, in the change form', async () => {
    const from = sender();
    await receive(db, inbound(from, text('hello')));
    const chat = await chatOf(from);
    await receive(db, inbound(from, text('I want to book')));
    const bookToken = await lastToken(chat.id);
    const confirm = await pickTime(
      bookToken,
      await formExchange(db, {
        token: bookToken,
        action: 'data_exchange',
        screen: 'WHAT',
        data: { branch: whitefield, service: physio, name: 'Zz Chat Mover' },
      }),
    );
    shown(await formExchange(db, { token: bookToken, action: 'data_exchange', screen: 'CONFIRM' }));
    expect(confirm.screen).toBe('CONFIRM');
    const clientId = (await chatOf(from)).clientId ?? '';
    const [visit] = await db.select().from(appointment).where(eq(appointment.clientId, clientId));
    if (!visit) throw new Error('no visit');

    // Now a client: the greeting offers the menu, and "change" opens the other form.
    await receive(db, inbound(from, { type: 'button', id: 'menu.change', title: 'Change' }));
    const moveToken = await lastToken(chat.id);
    expect(moveToken).not.toBe(bookToken);
    const pick = shown(await formExchange(db, { token: moveToken, action: 'INIT' }));
    expect(pick.screen).toBe('PICK');
    expect((pick.data.visits as Option[]).map((item) => item.id)).toEqual([visit.id]);

    const moveConfirm = await pickTime(
      moveToken,
      await formExchange(db, {
        token: moveToken,
        action: 'data_exchange',
        screen: 'PICK',
        data: { visit: visit.id, doing: 'move' },
      }),
    );
    expect(moveConfirm.screen).toBe('MOVE_CONFIRM');
    expect(String(moveConfirm.data.cost)).toContain('no fee');
    shown(
      await formExchange(db, { token: moveToken, action: 'data_exchange', screen: 'MOVE_CONFIRM' }),
    );
    const [afterMove] = await db.select().from(appointment).where(eq(appointment.id, visit.id));
    expect(afterMove?.status).toBe('booked');
    expect((await said(chat.id)).at(-1)?.body).toContain('Your visit is now');

    await receive(db, inbound(from, text('cancel my appointment')));
    const cancelToken = await lastToken(chat.id);
    const someoneElse = shown(
      await formExchange(db, {
        token: cancelToken,
        action: 'data_exchange',
        screen: 'PICK',
        data: { visit: randomUUID(), doing: 'cancel' },
      }),
    );
    // A visit that is not theirs cannot be picked.
    expect(someoneElse.screen).toBe('PICK');
    expect(someoneElse.data.has_error).toBe(true);
    const cancelScreen = shown(
      await formExchange(db, {
        token: cancelToken,
        action: 'data_exchange',
        screen: 'PICK',
        data: { visit: visit.id, doing: 'cancel' },
      }),
    );
    expect(cancelScreen.screen).toBe('CANCEL');
    shown(
      await formExchange(db, { token: cancelToken, action: 'data_exchange', screen: 'CANCEL' }),
    );
    const [afterCancel] = await db.select().from(appointment).where(eq(appointment.id, visit.id));
    expect(afterCancel?.status).toBe('cancelled');
    expect((await said(chat.id)).at(-1)?.body).toContain('is cancelled');
  });

  it('answers an emergency once, hands over, and then stays quiet', async () => {
    const from = sender();
    const result = await receive(db, inbound(from, text('I have chest pain and cannot breathe')));
    expect(result?.replies).toBe(1);
    const chat = await chatOf(from);
    expect(chat.state).toBe('staff');
    expect((await said(chat.id))[0]?.body).toContain('112');
    const next = await receive(db, inbound(from, text('hello?')));
    expect(next?.replies).toBe(0);
    expect((await chatOf(from)).unread).toBe(2);
  });

  it("opens a client's test phone only for their branch, and the owner's only for the owner", async () => {
    const elsewhere = (await db.select().from(branch)).find((place) => place.id !== whitefield);
    const [person] = await db
      .insert(client)
      .values({ fullName: 'Zz Reach', homeBranchId: whitefield })
      .returning({ id: client.id });
    if (!elsewhere || !person) throw new Error('no branch or client');
    const theirs = sender();
    await db
      .insert(conversation)
      .values({ waUserId: theirs, clientId: person.id, displayName: 'Zz Reach' });
    count += 1;

    const here = testUser('front_desk', [whitefield]);
    const there = testUser('front_desk', [elsewhere.id]);
    await expect(assertPhoneReach(db, here, theirs)).resolves.toBeUndefined();
    await expect(assertPhoneReach(db, there, theirs)).rejects.toThrow(AccessDeniedError);
    await expect(assertPhoneReach(db, testUser('owner'), theirs)).resolves.toBeUndefined();
    // A new person belongs to no branch yet: anyone who works with leads may hold that phone.
    await expect(assertPhoneReach(db, there, sender())).resolves.toBeUndefined();
    await expect(assertPhoneReach(db, testUser('marketing'), sender())).rejects.toThrow(
      AccessDeniedError,
    );
    const manager = testUser('branch_manager', [whitefield]);
    await expect(assertPhoneReach(db, manager, OWNER_SIM)).rejects.toThrow(AccessDeniedError);
    await expect(assertPhoneReach(db, testUser('owner'), OWNER_SIM)).resolves.toBeUndefined();
  });

  it("sends the evening summary to the owner's phone even when it was never opened", async () => {
    class Undo extends Error {}
    const owner = testUser('owner');
    await db
      .transaction(async (tx) => {
        // Everything here is thrown away at the end, so the owner's own test chat is untouched.
        const inside = tx as unknown as Db;
        const old = tx
          .select({ id: conversation.id })
          .from(conversation)
          .where(eq(conversation.waUserId, OWNER_SIM));
        await tx.delete(message).where(inArray(message.conversationId, old));
        await tx.delete(conversation).where(eq(conversation.waUserId, OWNER_SIM));

        // As it is straight after the sample data is rebuilt: no chat yet, but it has a name.
        const before = await phoneChat(inside, owner, OWNER_SIM);
        expect(before).toMatchObject({ name: 'Owner', chatId: null, isOwner: true });

        const actor = testActor('owner', [], randomUUID());
        await sendNow(inside, actor, { as: OWNER_SIM, key: 'day_summary' });
        const after = await phoneChat(inside, owner, OWNER_SIM);
        expect(after?.messages).toHaveLength(1);
        expect(after?.messages[0]).toMatchObject({ direction: 'out' });
        expect(after?.messages[0]?.body).toMatch(/^STAIRS today/);
        throw new Undo();
      })
      .catch((error: unknown) => {
        if (!(error instanceof Undo)) throw error;
      });
  });

  it('lets the desk reply, which takes the chat over, but only within 24 hours', async () => {
    const from = sender();
    await receive(db, inbound(from, text('What are your prices?')));
    const chat = await chatOf(from);
    const desk = testActor('front_desk', [whitefield], deskId);
    await replyAsStaff(db, desk, { chatId: chat.id, text: 'Happy to help. Which branch?' });
    const after = await chatOf(from);
    expect(after.state).toBe('staff');
    expect(after.unread).toBe(0);
    const last = (await said(chat.id)).at(-1);
    expect(last?.sentByStaffId).toBe(deskId);

    const marketing = testActor('marketing', [], randomUUID());
    await expect(replyAsStaff(db, marketing, { chatId: chat.id, text: 'Hi' })).rejects.toThrow();

    const late = new Date(Date.now() + 25 * 3_600_000);
    await expect(
      replyAsStaff(db, desk, { chatId: chat.id, text: 'Still there?' }, late),
    ).rejects.toThrow(UserError);
  });
});
