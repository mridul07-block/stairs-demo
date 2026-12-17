import { after } from 'next/server';
import { finished, instance, refused, wait } from '../../../lib';

export const dynamic = 'force-dynamic';

/** Like the WhatsApp webhook: answer at once, then work for 5 seconds in the background. */
export async function POST(request) {
  const no = refused(request);
  if (no) return no;
  const { id } = await request.json();
  const answeredAt = Date.now();
  after(async () => {
    await wait(5000);
    const tookMs = Date.now() - answeredAt;
    finished.set(String(id), { tookMs, instance });
    console.log(JSON.stringify({ event: 'BACKGROUND_DONE', id, tookMs, instance }));
  });
  return Response.json({ received: true, instance });
}

/** Sends nothing while waiting: asking too early would keep the server awake and hide a failure. */
export function GET(request) {
  const id = new URL(request.url).searchParams.get('id');
  return refused(request) ?? Response.json({ instance, result: finished.get(String(id)) ?? null });
}
