import { after } from 'next/server';
import { appDb } from '@/db';
import { serverEnv } from '@/lib/env';
import {
  handleEvents,
  readWebhook,
  verifyTokenMatches,
  verifyWebhookSignature,
} from '@/modules/messaging';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Meta's one-time check when the webhook address is saved in its dashboard. */
export function GET(request: Request): Response {
  const params = new URL(request.url).searchParams;
  const challenge = params.get('hub.challenge');
  if (
    params.get('hub.mode') === 'subscribe' &&
    challenge &&
    verifyTokenMatches(params.get('hub.verify_token'), serverEnv().WHATSAPP_VERIFY_TOKEN)
  ) {
    return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  return new Response('Forbidden', { status: 403 });
}

/**
 * Messages and delivery news from WhatsApp. Only a body signed with our app secret is read. Meta
 * is answered at once and the work is done straight after, so it never waits and never repeats
 * a message because we were slow.
 */
export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  const signed = verifyWebhookSignature(
    raw,
    request.headers.get('x-hub-signature-256'),
    serverEnv().WHATSAPP_APP_SECRET,
  );
  if (!signed) return new Response('Unauthorized', { status: 401 });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  const events = readWebhook(body);
  if (events.length > 0) {
    after(async () => {
      try {
        await handleEvents(appDb(), events);
      } catch {
        // The words of a message never go to the log; each event's own error is stored with it.
        console.error('whatsapp: a webhook could not be handled');
      }
    });
  }
  return new Response('OK', { status: 200 });
}
