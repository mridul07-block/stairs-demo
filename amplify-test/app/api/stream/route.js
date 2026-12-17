import { refused, wait } from '../../../lib';

export const dynamic = 'force-dynamic';

/** Five lines, one a second: they arrive one by one only where streaming works. */
export function GET(request) {
  const no = refused(request);
  if (no) return no;
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      for (let n = 1; n <= 5; n += 1) {
        controller.enqueue(encoder.encode(`line ${n}\n`));
        await wait(1000);
      }
      controller.close();
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } });
}
