import 'server-only';
import { headers } from 'next/headers';
import { toString as qrToString } from 'qrcode';
import { serverEnv } from '@/lib/env';

/** A link as staff hand it over: the path, the full address, and that address as a QR code. */
export interface SharedLink {
  path: string;
  url: string;
  /** A complete `<svg>` made on the server from our own address. */
  qrSvg: string;
}

/** A QR code as an SVG picture, dark on white with a quiet edge so phone cameras read it. */
export async function qrSvg(text: string): Promise<string> {
  return qrToString(text, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
}

/**
 * The address of this site, for example https://demo.example. Online it is the address we set
 * ourselves (APP_URL), never one read from the request, so nobody can make a link carry a real
 * token to a site of their choosing. On this PC it is the address the person asking reached us
 * at, so a QR code also works for a phone on the same Wi-Fi.
 */
async function siteOrigin(): Promise<string> {
  const env = serverEnv();
  if (env.APP_URL && env.VERCEL_ENV) return env.APP_URL.replace(/\/+$/, '');
  const head = await headers();
  const host = head.get('x-forwarded-host') ?? head.get('host') ?? 'localhost:3100';
  const name = host.replace(/:\d+$/, '');
  const local = name === 'localhost' || name === '127.0.0.1' || name === '[::1]';
  const protocol = head.get('x-forwarded-proto') ?? (local ? 'http' : 'https');
  return `${protocol}://${host}`;
}

/** Call from a server action or a page: it reads the request to learn the site's address. */
export async function shareLink(path: string): Promise<SharedLink> {
  const url = `${await siteOrigin()}${path}`;
  return { path, url, qrSvg: await qrSvg(url) };
}
