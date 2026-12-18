import 'server-only';
import { headers } from 'next/headers';
import { toString as qrToString } from 'qrcode';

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

/** The address of this site as the person asking reached it, for example https://demo.example. */
async function siteOrigin(): Promise<string> {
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
