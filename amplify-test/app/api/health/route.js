import { instance, refused } from '../../../lib';

export const dynamic = 'force-dynamic';

export function GET(request) {
  return (
    refused(request) ??
    Response.json({ ok: true, instance, node: process.version, region: process.env.AWS_REGION ?? 'local' })
  );
}
