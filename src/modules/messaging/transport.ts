import 'server-only';
import { z } from 'zod';
import { serverEnv } from '@/lib/env';

/**
 * The one way out to WhatsApp: builders for each kind of message, and `sendToWhatsApp`, which
 * posts one to Meta's Cloud API (`POST /v27.0/{phone-number-id}/messages`). The builders are plain
 * functions; only the sender touches the network, and it does nothing when WhatsApp is not set up.
 */
export const GRAPH_VERSION = 'v27.0';

/** Meta must answer within this (a technical limit, not a business rule). */
const SEND_TIMEOUT_MS = 8_000;

/** Meta's own limits on what a message may hold. */
export const MAX_REPLY_BUTTONS = 3;
export const MAX_BUTTON_TITLE = 20;
export const MAX_LIST_ROWS = 10;
export const MAX_ROW_TITLE = 24;
export const MAX_ROW_DESCRIPTION = 72;

/** Who a message goes to: the phone number when we have it, else Meta's business-scoped ID. */
export interface Recipient {
  waUserId?: string;
  phone?: string;
}

/** A request body for Meta's messages endpoint, as the builders below make it. */
export type WhatsAppBody = Record<string, unknown> & {
  messaging_product: 'whatsapp';
  type: string;
};

/** A message Meta would refuse: too many buttons, a title too long, no one to send it to. */
export class MessageShapeError extends Error {
  override name = 'MessageShapeError';
}

export interface ReplyButton {
  id: string;
  title: string;
}

export interface ListRow {
  id: string;
  title: string;
  description?: string;
}

export interface ListSection {
  title?: string;
  rows: readonly ListRow[];
}

/** Text shown above and below the body of a message with buttons, a list or a form. */
interface Frame {
  body: string;
  header?: string;
  footer?: string;
}

export type ButtonsContent = Frame & { buttons: readonly ReplyButton[] };

/** `button` is the label of the button that opens the list. */
export type ListContent = Frame & { button: string; sections: readonly ListSection[] };

/**
 * A button that opens a form. The form is named by Meta's ID or by its name. `screen` and `data`
 * are where it opens and with what; `draft` opens the form as last saved, before it is published.
 */
export type FlowContent = Frame & {
  token: string;
  cta: string;
  action: 'navigate' | 'data_exchange';
  screen?: string;
  data?: Record<string, unknown>;
  draft?: boolean;
} & ({ flowId: string; flowName?: undefined } | { flowName: string; flowId?: undefined });

/** The value of one button on a template, by the button's place on it (0 is the first). */
export type TemplateButton =
  | { index: number; type: 'url'; suffix: string }
  | { index: number; type: 'quick_reply'; payload: string }
  | { index: number; type: 'flow'; token: string };

export interface TemplateContent {
  /** The name registered with Meta. */
  name: string;
  /** For example "en". */
  language: string;
  /** The body's values, in the template's order. */
  body?: readonly string[];
  buttons?: readonly TemplateButton[];
}

export interface LocationContent {
  latitude: number;
  longitude: number;
  name: string;
  address: string;
}

/**
 * Counted the strict way (UTF-16 units, so an emoji is two): Meta does not say how it counts, and
 * this way nothing that passes here can be over its limit.
 */
function limit(what: string, value: string, max: number): void {
  if (value.trim() === '') throw new MessageShapeError(`${what} is empty.`);
  if (value.length > max) {
    throw new MessageShapeError(
      `${what} is ${value.length} characters; WhatsApp allows ${max}: "${value}".`,
    );
  }
}

/** `to` with the number's digits, or `recipient` with Meta's ID for someone whose number is hidden. */
function address(
  to: Recipient,
): { recipient_type: 'individual'; to: string } | { recipient: string } {
  const digits = to.phone?.replace(/\D/g, '');
  if (digits) return { recipient_type: 'individual', to: digits };
  const waUserId = to.waUserId?.trim();
  if (waUserId) return { recipient: waUserId };
  throw new MessageShapeError('A WhatsApp message needs a phone number or a WhatsApp user ID.');
}

function body(to: Recipient, type: string, content: unknown): WhatsAppBody {
  return { messaging_product: 'whatsapp', ...address(to), type, [type]: content };
}

function interactive(to: Recipient, type: string, frame: Frame, action: unknown): WhatsAppBody {
  return body(to, 'interactive', {
    type,
    ...(frame.header ? { header: { type: 'text', text: frame.header } } : {}),
    body: { text: frame.body },
    ...(frame.footer ? { footer: { text: frame.footer } } : {}),
    action,
  });
}

/** Plain text. Links are not previewed unless asked. */
export function textMessage(
  to: Recipient,
  text: string,
  options: { previewUrl?: boolean } = {},
): WhatsAppBody {
  return body(to, 'text', { preview_url: options.previewUrl ?? false, body: text });
}

/** Text with one to three reply buttons under it. */
export function buttonsMessage(to: Recipient, content: ButtonsContent): WhatsAppBody {
  const { buttons } = content;
  if (buttons.length < 1 || buttons.length > MAX_REPLY_BUTTONS) {
    throw new MessageShapeError(
      `A message has ${buttons.length} reply buttons; WhatsApp allows 1 to ${MAX_REPLY_BUTTONS}.`,
    );
  }
  for (const button of buttons) limit('A reply button title', button.title, MAX_BUTTON_TITLE);
  return interactive(to, 'button', content, {
    buttons: buttons.map(({ id, title }) => ({ type: 'reply', reply: { id, title } })),
  });
}

/** Text with a button that opens a list of up to ten rows, in sections. */
export function listMessage(to: Recipient, content: ListContent): WhatsAppBody {
  const rows = content.sections.flatMap((section) => section.rows);
  if (rows.length < 1 || rows.length > MAX_LIST_ROWS) {
    throw new MessageShapeError(
      `A list has ${rows.length} rows; WhatsApp allows 1 to ${MAX_LIST_ROWS} in all.`,
    );
  }
  limit('The label of the button that opens a list', content.button, MAX_BUTTON_TITLE);
  for (const row of rows) {
    limit('A list row title', row.title, MAX_ROW_TITLE);
    if (row.description) limit('A list row description', row.description, MAX_ROW_DESCRIPTION);
  }
  for (const section of content.sections) {
    if (section.title) limit('A list section title', section.title, MAX_ROW_TITLE);
  }
  return interactive(to, 'list', content, {
    button: content.button,
    sections: content.sections.map((section) => ({
      ...(section.title ? { title: section.title } : {}),
      rows: section.rows.map(({ id, title, description }) => ({
        id,
        title,
        ...(description ? { description } : {}),
      })),
    })),
  });
}

/** Text with a button that opens a form inside WhatsApp. */
export function flowMessage(to: Recipient, content: FlowContent): WhatsAppBody {
  if (!content.flowId && !content.flowName) {
    throw new MessageShapeError("A form message needs the form's ID or its name.");
  }
  const form = content.flowId ? { flow_id: content.flowId } : { flow_name: content.flowName };
  if (content.data && !content.screen) {
    throw new MessageShapeError('A form message with opening data needs its opening screen.');
  }
  // Meta refuses an empty `data`, so it goes only when it holds something.
  const data = content.data && Object.keys(content.data).length > 0 ? content.data : undefined;
  return interactive(to, 'flow', content, {
    name: 'flow',
    parameters: {
      flow_message_version: '3',
      flow_token: content.token,
      ...form,
      flow_cta: content.cta,
      flow_action: content.action,
      ...(content.screen
        ? { flow_action_payload: { screen: content.screen, ...(data ? { data } : {}) } }
        : {}),
      ...(content.draft ? { mode: 'draft' } : {}),
    },
  });
}

function templateButton(button: TemplateButton) {
  const common = { type: 'button', sub_type: button.type, index: String(button.index) };
  switch (button.type) {
    case 'url':
      return { ...common, parameters: [{ type: 'text', text: button.suffix }] };
    case 'quick_reply':
      return { ...common, parameters: [{ type: 'payload', payload: button.payload }] };
    case 'flow':
      return { ...common, parameters: [{ type: 'action', action: { flow_token: button.token } }] };
  }
}

/** A message approved by Meta beforehand: the only kind allowed outside the 24 hour window. */
export function templateMessage(to: Recipient, content: TemplateContent): WhatsAppBody {
  const components = [
    ...(content.body?.length
      ? [{ type: 'body', parameters: content.body.map((text) => ({ type: 'text', text })) }]
      : []),
    ...(content.buttons ?? []).map(templateButton),
  ];
  return body(to, 'template', {
    name: content.name,
    language: { code: content.language },
    ...(components.length > 0 ? { components } : {}),
  });
}

/** A pin on a map. */
export function locationMessage(to: Recipient, content: LocationContent): WhatsAppBody {
  const { latitude, longitude, name, address: place } = content;
  return body(to, 'location', { latitude, longitude, name, address: place });
}

export type SendResult =
  | { status: 'sent'; waMessageId: string }
  | { status: 'failed'; error: string; code?: number }
  | { status: 'not_configured' };

const optionalText = z.string().optional().catch(undefined);

/** Meta's answer: the new message's ID, or what went wrong. */
const answerSchema = z.object({
  messages: z
    .array(z.object({ id: z.string().min(1) }))
    .optional()
    .catch(undefined),
  error: z
    .object({
      message: optionalText,
      code: z.number().optional().catch(undefined),
      error_data: z.object({ details: optionalText }).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
});

const timedOut = (error: unknown) =>
  error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name);

/**
 * Sends one message. Without the number's ID and the access token it reports `not_configured`
 * and calls no one, so the demo runs with no Meta account. A refusal, a timeout or a network
 * fault comes back as `failed`, never as a thrown error. The token is never logged or returned.
 */
export async function sendToWhatsApp(message: WhatsAppBody): Promise<SendResult> {
  const { WHATSAPP_PHONE_NUMBER_ID: phoneNumberId, WHATSAPP_ACCESS_TOKEN: token } = serverEnv();
  if (!phoneNumberId || !token) return { status: 'not_configured' };

  let response: Response;
  let answer: z.infer<typeof answerSchema> = {};
  const signal = AbortSignal.timeout(SEND_TIMEOUT_MS);
  try {
    response = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(message),
        cache: 'no-store',
        signal,
      },
    );
    // An answer that is not JSON still has its HTTP status; one cut off by the timeout does not.
    const raw: unknown = await response.json().catch((error: unknown) => {
      if (signal.aborted || timedOut(error)) throw error;
      return null;
    });
    const parsed = answerSchema.safeParse(raw);
    if (parsed.success) answer = parsed.data;
  } catch (error) {
    // The cause is not passed on: our own words are enough, and it must never carry the token.
    return {
      status: 'failed',
      error: timedOut(error)
        ? 'WhatsApp did not answer in time.'
        : 'WhatsApp could not be reached.',
    };
  }

  const waMessageId = answer.messages?.[0]?.id;
  if (response.ok && waMessageId) return { status: 'sent', waMessageId };
  const { message: said, code, error_data: more } = answer.error ?? {};
  const words = [said, more?.details].filter((part) => part && part.trim() !== '');
  return {
    status: 'failed',
    error:
      words.length > 0
        ? words.join(': ')
        : response.ok
          ? 'WhatsApp accepted the message but gave no message ID.'
          : `WhatsApp refused the message (HTTP ${response.status}).`,
    ...(code === undefined ? {} : { code }),
  };
}
