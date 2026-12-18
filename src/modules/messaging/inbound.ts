import { z } from 'zod';

/**
 * Reading Meta's WhatsApp webhook (Graph API v27.0). `readWebhook` turns a signed body into a flat
 * list of small events: messages people sent us, and how the messages we sent are getting on.
 * Meta adds fields without notice and is moving from phone numbers to its own user IDs, so every
 * part is checked on its own: an odd item is skipped, the rest are kept, and nothing throws.
 */

/** The outer shape only; what is inside each change is checked item by item. */
export const webhookBodySchema = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z.array(z.unknown()),
});

const entrySchema = z.object({ changes: z.array(z.unknown()) });

const changeSchema = z.object({
  field: z.literal('messages'),
  value: z.object({
    contacts: z.array(z.unknown()).optional(),
    messages: z.array(z.unknown()).optional(),
    statuses: z.array(z.unknown()).optional(),
  }),
});

/** Unix seconds, as text or a number. */
const unixSeconds = z
  .union([z.string().regex(/^\d{1,12}$/), z.int().nonnegative()])
  .transform((seconds) => new Date(Number(seconds) * 1000));

/** Meta sends numbers; text that reads as a number is taken too. */
const coordinate = z
  .union([z.number(), z.string().trim().min(1).transform(Number)])
  .pipe(z.number());

const text = z.string().optional().catch(undefined);

/** A person in `contacts`. The number (`wa_id`) may be missing; `user_id` is Meta's own ID. */
export const webhookContactSchema = z.object({
  wa_id: text,
  user_id: text,
  profile: z.object({ name: text }).optional().catch(undefined),
});

const replySchema = z.object({ id: z.string(), title: z.string() });

/**
 * A message sent to us. Only the ID, the time and the type must be right; a content part that is
 * not as expected is dropped, so the message still arrives, as "other".
 */
export const webhookMessageSchema = z.object({
  id: z.string().min(1),
  /** The sender's number without the plus. May be missing. */
  from: text,
  /** The sender's business-scoped user ID. */
  from_user_id: text,
  timestamp: unixSeconds,
  type: z.string().min(1),
  text: z.object({ body: z.string() }).optional().catch(undefined),
  /** A quick-reply button on a template. */
  button: z
    .object({ text: z.string(), payload: z.string().optional() })
    .optional()
    .catch(undefined),
  interactive: z
    .object({
      button_reply: replySchema.optional().catch(undefined),
      list_reply: replySchema.optional().catch(undefined),
      /** A finished form; its answers come as JSON text. */
      nfm_reply: z.object({ response_json: z.string() }).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
  location: z.object({ latitude: coordinate, longitude: coordinate }).optional().catch(undefined),
  /** Present when the chat was started from a click-to-WhatsApp ad. */
  referral: z
    .object({ source_id: text, source_url: text, headline: text, ctwa_clid: text })
    .optional()
    .catch(undefined),
});

export const INBOUND_STATUSES = ['sent', 'delivered', 'read', 'failed'] as const;
export type InboundStatusName = (typeof INBOUND_STATUSES)[number];

/** News of a message we sent. */
export const webhookStatusSchema = z.object({
  id: z.string().min(1),
  status: z.enum(INBOUND_STATUSES),
  timestamp: unixSeconds,
  errors: z
    .array(
      z.object({
        code: z.number().optional().catch(undefined),
        title: text,
        message: text,
        error_data: z.object({ details: text }).optional().catch(undefined),
      }),
    )
    .optional()
    .catch(undefined),
});

/** Who wrote to us. At least one of the ID and the number is present. */
export interface InboundSender {
  /** Meta's business-scoped user ID. */
  waUserId?: string;
  /** E.164, with the plus. */
  phone?: string;
  /** The profile name they chose; not checked by anyone. */
  name?: string;
}

export type InboundContent =
  | { type: 'text'; text: string }
  | { type: 'button'; id: string; title: string }
  | { type: 'list'; id: string; title: string }
  | { type: 'form'; token?: string; data: Record<string, unknown> }
  | { type: 'location'; latitude: number; longitude: number }
  | { type: 'other'; waType: string };

/** The ad a chat was started from. */
export interface InboundReferral {
  sourceId?: string;
  sourceUrl?: string;
  headline?: string;
  ctwaClid?: string;
}

export interface InboundMessage {
  kind: 'message';
  /** Stable for this message, so a repeat delivery is recognised: `msg:<id>`. */
  key: string;
  waMessageId: string;
  from: InboundSender;
  at: Date;
  content: InboundContent;
  referral?: InboundReferral;
}

export interface InboundStatus {
  kind: 'status';
  /** `status:<id>:<status>`: each step of one message counts once. */
  key: string;
  waMessageId: string;
  status: InboundStatusName;
  at: Date;
  /** Why it failed, in Meta's words. */
  error?: string;
}

export type InboundEvent = InboundMessage | InboundStatus;

type WebhookContact = z.infer<typeof webhookContactSchema>;
type WebhookMessage = z.infer<typeof webhookMessageSchema>;
type WebhookStatus = z.infer<typeof webhookStatusSchema>;

/** Drops keys with no value, so events compare and store cleanly. */
function compact<T extends object>(value: T): T {
  // Safe: only keys whose value is undefined go, and every one of those is optional in T.
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;
}

const blankAsNone = (value: string | undefined) => value?.trim() || undefined;

/** Meta gives a number as digits without the plus; anything else is not a number we can use. */
function e164(value: string | undefined): string | undefined {
  const digits = value?.trim().replace(/^\+/, '');
  return digits && /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : undefined;
}

/** The contact Meta listed for this sender: matched by ID or number, else the only one given. */
function contactOf(
  message: WebhookMessage,
  contacts: WebhookContact[],
): WebhookContact | undefined {
  const { from, from_user_id: userId } = message;
  const matched = contacts.find(
    (person) =>
      (userId !== undefined && person.user_id === userId) ||
      (from !== undefined && person.wa_id === from),
  );
  if (matched || contacts.length !== 1) return matched;
  const [only] = contacts;
  const differs = (a: string | undefined, b: string | undefined) =>
    a !== undefined && b !== undefined && a !== b;
  return differs(only?.user_id, userId) || differs(only?.wa_id, from) ? undefined : only;
}

function senderOf(message: WebhookMessage, contacts: WebhookContact[]): InboundSender | null {
  const contact = contactOf(message, contacts);
  const sender = compact<InboundSender>({
    waUserId: blankAsNone(message.from_user_id) ?? blankAsNone(contact?.user_id),
    phone: e164(message.from) ?? e164(contact?.wa_id),
    name: blankAsNone(contact?.profile?.name),
  });
  return sender.waUserId || sender.phone ? sender : null;
}

function formAnswers(json: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(json);
    return z.record(z.string(), z.unknown()).safeParse(parsed).data ?? null;
  } catch {
    return null;
  }
}

function contentOf(message: WebhookMessage): InboundContent {
  const { type, interactive } = message;
  if (type === 'text' && message.text) return { type: 'text', text: message.text.body };
  if (type === 'button' && message.button) {
    const { text: title, payload } = message.button;
    return { type: 'button', id: payload ?? title, title };
  }
  if (type === 'interactive' && interactive?.button_reply) {
    return { type: 'button', ...interactive.button_reply };
  }
  if (type === 'interactive' && interactive?.list_reply) {
    return { type: 'list', ...interactive.list_reply };
  }
  if (type === 'interactive' && interactive?.nfm_reply) {
    const data = formAnswers(interactive.nfm_reply.response_json);
    if (data) {
      const token = typeof data.flow_token === 'string' ? data.flow_token : undefined;
      return compact<InboundContent>({ type: 'form', token, data });
    }
  }
  if (type === 'location' && message.location) return { type: 'location', ...message.location };
  return { type: 'other', waType: type };
}

function referralOf(message: WebhookMessage): InboundReferral | undefined {
  if (!message.referral) return undefined;
  const referral = compact<InboundReferral>({
    sourceId: blankAsNone(message.referral.source_id),
    sourceUrl: blankAsNone(message.referral.source_url),
    headline: blankAsNone(message.referral.headline),
    ctwaClid: blankAsNone(message.referral.ctwa_clid),
  });
  return Object.keys(referral).length > 0 ? referral : undefined;
}

function messageEvent(message: WebhookMessage, contacts: WebhookContact[]): InboundMessage | null {
  const from = senderOf(message, contacts);
  if (!from) return null;
  return compact<InboundMessage>({
    kind: 'message',
    key: `msg:${message.id}`,
    waMessageId: message.id,
    from,
    at: message.timestamp,
    content: contentOf(message),
    referral: referralOf(message),
  });
}

function statusEvent(status: WebhookStatus): InboundStatus {
  const problem = status.status === 'failed' ? status.errors?.[0] : undefined;
  const words = [problem?.title ?? problem?.message, problem?.error_data?.details]
    .map(blankAsNone)
    .filter((part) => part !== undefined);
  const code = problem?.code === undefined ? undefined : `code ${problem.code}`;
  const error =
    words.length > 0 && code ? `${words.join(': ')} (${code})` : words.join(': ') || code;
  return compact<InboundStatus>({
    kind: 'status',
    key: `status:${status.id}:${status.status}`,
    waMessageId: status.id,
    status: status.status,
    at: status.timestamp,
    error,
  });
}

/** Each item that passes the schema; the others are left out. */
function passing<T>(schema: z.ZodType<T>, items: readonly unknown[] | undefined): T[] {
  return (items ?? []).flatMap((item) => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * Every message and status in a webhook body, in the order Meta gave them. Anything else (another
 * object, another field, a status we do not follow, a message from no one) is left out. Never
 * throws, whatever it is given.
 */
export function readWebhook(body: unknown): InboundEvent[] {
  const envelope = webhookBodySchema.safeParse(body);
  if (!envelope.success) return [];
  const events: InboundEvent[] = [];
  for (const entry of passing(entrySchema, envelope.data.entry)) {
    for (const { value } of passing(changeSchema, entry.changes)) {
      const contacts = passing(webhookContactSchema, value.contacts);
      for (const message of passing(webhookMessageSchema, value.messages)) {
        const event = messageEvent(message, contacts);
        if (event) events.push(event);
      }
      events.push(...passing(webhookStatusSchema, value.statuses).map(statusEvent));
    }
  }
  return events;
}
