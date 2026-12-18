'use server';

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { appDb } from '@/db';
import { UserError, type Result } from '@/lib/result';
import { assertCan, attempt } from '@/modules/access';
import { receive, replyAsStaff } from './chat';
import { formExchange, type FormAnswer } from './forms';
import {
  assertPhoneReach,
  isPhoneForm,
  isPhoneId,
  newPhoneId,
  phoneAsClient,
  phoneAsOwner,
  phoneName,
  SEND_NOW,
  sendNow,
} from './phone';

const phoneId = z.string().refine(isPhoneId);
const said = z.union([
  z.object({ type: z.literal('text'), text: z.string().trim().min(1).max(1000) }),
  z.object({
    type: z.enum(['button', 'list']),
    id: z.string().min(1).max(200),
    title: z.string().min(1).max(100),
  }),
]);

/** Something typed or pressed on the test phone. It takes the path a real message takes. */
export async function phoneSendAction(as: string, content: unknown): Promise<Result> {
  return attempt(async (_actor, user) => {
    assertCan(user, 'leads.work');
    const waUserId = phoneId.parse(as);
    await assertPhoneReach(appDb(), user, waUserId);
    const waMessageId = `sim.${randomUUID()}`;
    await receive(appDb(), {
      kind: 'message',
      key: `msg:${waMessageId}`,
      waMessageId,
      from: { waUserId, name: phoneName(waUserId) },
      at: new Date(),
      content: said.parse(content),
    });
    return undefined;
  });
}

/** One screen of a form on the test phone: the same exchange WhatsApp makes with our server. */
export async function phoneFormAction(
  token: string,
  action: 'INIT' | 'data_exchange' | 'BACK',
  screen: string | undefined,
  data: Record<string, unknown>,
): Promise<Result<FormAnswer>> {
  return attempt<FormAnswer>(async (_actor, user) => {
    assertCan(user, 'leads.work');
    const db = appDb();
    const input = z
      .object({
        token: z.string().min(10).max(100),
        action: z.enum(['INIT', 'data_exchange', 'BACK']),
        screen: z.string().max(40).optional(),
        data: z.record(z.string(), z.unknown()),
      })
      .parse({ token, action, screen, data });
    const formPhone = await isPhoneForm(db, input.token);
    if (!formPhone) throw new UserError('This form was not opened from the test phone.');
    await assertPhoneReach(db, user, formPhone);
    return { data: await formExchange(db, input) };
  });
}

/** A new person on the test phone, optionally arriving from one of the sample ads. */
export async function phoneNewAction(
  adCode?: string,
): Promise<Result<{ as: string; say: string }>> {
  return attempt<{ as: string; say: string }>(async (_actor, user) => {
    assertCan(user, 'leads.work');
    const code = z
      .string()
      .regex(/^[A-Z0-9]{2,12}$/)
      .optional()
      .parse(adCode);
    // A real ad opens WhatsApp with a message already typed; the code in it names the ad.
    const say = code ? `Hi, I saw your ad and would like to know more (ref: ${code})` : '';
    return Promise.resolve({ data: { as: newPhoneId(), say } });
  });
}

export async function phoneAsClientAction(clientId: string): Promise<Result<{ as: string }>> {
  return attempt<{ as: string }>(async (actor) => {
    return { data: { as: await phoneAsClient(appDb(), actor, z.uuid().parse(clientId)) } };
  });
}

export async function phoneAsOwnerAction(): Promise<Result<{ as: string }>> {
  return attempt<{ as: string }>(async (actor) => {
    return { data: { as: await phoneAsOwner(appDb(), actor) } };
  });
}

/** Sends one of the timed messages to the test phone now. */
export async function sendNowAction(as: string, key: string): Promise<Result> {
  return attempt(async (actor) => {
    await sendNow(appDb(), actor, { as: phoneId.parse(as), key: z.enum(SEND_NOW).parse(key) });
    return 'Sent to the test phone.';
  });
}

/** A staff member answers in a chat. The assistant goes quiet in that chat. */
export async function replyChatAction(chatId: string, text: string): Promise<Result> {
  return attempt(async (actor) => {
    await replyAsStaff(appDb(), actor, {
      chatId: z.uuid().parse(chatId),
      text: z.string().max(4000).parse(text),
    });
    return 'Sent. You are answering this chat now.';
  });
}
