import { refused, wait } from '../../../lib';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request) {
  const no = refused(request);
  if (no) return no;
  const asked = Number(new URL(request.url).searchParams.get('seconds') ?? 1);
  const seconds = Math.min(Math.max(Number.isFinite(asked) ? asked : 1, 0), 55);
  await wait(seconds * 1000);
  return Response.json({ waited: seconds });
}
