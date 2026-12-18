import type { ServerEnv } from '@/lib/env';
import {
  buttonsMessage,
  flowMessage,
  listMessage,
  locationMessage,
  templateMessage,
  textMessage,
  type Recipient,
  type WhatsAppBody,
} from './transport';

/**
 * A message we want to send, before it becomes Meta's JSON. The assistant, the forms, the timed
 * messages and staff replies all produce these; one place turns them into what WhatsApp accepts
 * and into the line the chat screen shows.
 */
export type FormKind = 'booking' | 'change';

export type Outgoing =
  | { kind: 'text'; body: string }
  | { kind: 'buttons'; body: string; buttons: { id: string; title: string }[] }
  | {
      kind: 'list';
      body: string;
      button: string;
      rows: { id: string; title: string; description?: string }[];
    }
  /** A button that opens a form inside WhatsApp. The token is added when the form is opened. */
  | { kind: 'form'; form: FormKind; body: string; cta: string; token?: string }
  | { kind: 'location'; name: string; address: string; latitude: number; longitude: number }
  /** An approved message for outside the 24 hour window. `body` is the text with values filled in. */
  | {
      kind: 'template';
      key: string;
      metaName: string;
      language: string;
      values: string[];
      body: string;
    };

/** What a person reading the chat in the app sees for this message. */
export function shownText(message: Outgoing): string {
  switch (message.kind) {
    case 'text':
    case 'template':
      return message.body;
    case 'buttons':
      return `${message.body}\n${message.buttons.map((button) => `[ ${button.title} ]`).join('  ')}`;
    case 'list':
      return `${message.body}\n[ ${message.button} ]`;
    case 'form':
      return `${message.body}\n[ ${message.cta} ]`;
    case 'location':
      return `Map pin: ${message.name}, ${message.address}`;
  }
}

/**
 * Meta's request body for a message, or null when it cannot be sent as it is (a form with no
 * form ID configured goes out as its text, so the person still gets an answer).
 */
export function wireOf(
  message: Outgoing,
  to: Recipient,
  env: Pick<
    ServerEnv,
    'WHATSAPP_BOOKING_FLOW_ID' | 'WHATSAPP_CHANGE_FLOW_ID' | 'WHATSAPP_FLOWS_DRAFT'
  >,
): WhatsAppBody {
  switch (message.kind) {
    case 'text':
      return textMessage(to, message.body);
    case 'buttons':
      return buttonsMessage(to, { body: message.body, buttons: message.buttons });
    case 'list':
      return listMessage(to, {
        body: message.body,
        button: message.button,
        sections: [{ rows: message.rows }],
      });
    case 'form': {
      const flowId =
        message.form === 'booking' ? env.WHATSAPP_BOOKING_FLOW_ID : env.WHATSAPP_CHANGE_FLOW_ID;
      if (!flowId || !message.token) return textMessage(to, message.body);
      return flowMessage(to, {
        body: message.body,
        cta: message.cta,
        token: message.token,
        flowId,
        action: 'data_exchange',
        draft: env.WHATSAPP_FLOWS_DRAFT === 'true',
      });
    }
    case 'location':
      return locationMessage(to, message);
    case 'template':
      return templateMessage(to, {
        name: message.metaName,
        language: message.language,
        body: message.values,
      });
  }
}
