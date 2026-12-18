import { appDb } from '@/db';
import { serverEnv } from '@/lib/env';
import {
  decryptFlowRequest,
  encryptedFlowRequestSchema,
  encryptFlowResponse,
  FlowDecryptError,
  flowPrivateKey,
  flowRequestSchema,
  formExchange,
  verifyWebhookSignature,
} from '@/modules/messaging';

export const dynamic = 'force-dynamic';
export const maxDuration = 15;

const KINDS = new Set(['booking', 'change']);
const plain = (body: string, status: number) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain' } });

/**
 * The address WhatsApp calls for every screen of a form. The request is encrypted to our key and
 * signed with our app secret; the answer goes back encrypted to the same request. The status
 * numbers are Meta's own: 432 a bad signature, 421 cannot be opened, 427 the form has ended.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ kind: string }> },
): Promise<Response> {
  const { kind } = await context.params;
  if (!KINDS.has(kind)) return plain('Not found', 404);
  const env = serverEnv();
  if (!env.WHATSAPP_FLOW_PRIVATE_KEY || !env.WHATSAPP_APP_SECRET) {
    return plain('Forms are not set up', 503);
  }
  const raw = await request.text();
  if (
    !verifyWebhookSignature(
      raw,
      request.headers.get('x-hub-signature-256'),
      env.WHATSAPP_APP_SECRET,
    )
  ) {
    return plain('Bad signature', 432);
  }

  let opened;
  try {
    const sealed = encryptedFlowRequestSchema.parse(JSON.parse(raw));
    opened = decryptFlowRequest(sealed, flowPrivateKey(env.WHATSAPP_FLOW_PRIVATE_KEY));
  } catch (error) {
    if (error instanceof FlowDecryptError) return plain('Cannot be opened', 421);
    return plain('Bad request', 400);
  }
  const asked = flowRequestSchema.safeParse(opened.body);
  if (!asked.success) return plain('Bad request', 400);
  const answer = (body: unknown) => plain(encryptFlowResponse(body, opened.aesKey, opened.iv), 200);

  if (asked.data.action === 'ping') return answer({ data: { status: 'active' } });
  // Meta tells us when a screen we sent could not be shown. There is nothing to do but say so.
  if (asked.data.data && 'error' in asked.data.data) {
    console.error('whatsapp: a form screen was refused by the phone');
    return answer({ data: { acknowledged: true } });
  }
  if (!asked.data.flow_token) return plain('The form has ended', 427);

  const result = await formExchange(appDb(), {
    token: asked.data.flow_token,
    action:
      asked.data.action === 'INIT' || asked.data.action === 'BACK'
        ? asked.data.action
        : 'data_exchange',
    screen: asked.data.screen,
    data: asked.data.data,
  });
  if (!result.ok) return plain('The form has ended', 427);
  return answer({ screen: result.screen, data: result.data });
}
