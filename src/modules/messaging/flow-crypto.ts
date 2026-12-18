import {
  constants,
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  privateDecrypt,
  type KeyObject,
} from 'node:crypto';
import { z } from 'zod';

/**
 * Meta's encryption for the endpoint behind a WhatsApp form (a "Flow"). Each request brings a
 * fresh AES-128 key wrapped with our RSA public key (OAEP, SHA-256) and the form's data sealed
 * with AES-128-GCM, the last 16 bytes being the tag. The answer is sealed with the same key and
 * the IV with every bit flipped, and goes back as Base64 text. Nothing decrypted is ever logged.
 *
 * For the route: a body that is not this envelope is 400; `FlowDecryptError` is 421, which makes
 * Meta fetch our public key again and retry; `FlowKeyError` is our own setup, not the request.
 */

/** The body Meta posts to a form endpoint. */
export const encryptedFlowRequestSchema = z.object({
  encrypted_flow_data: z.string().min(1),
  encrypted_aes_key: z.string().min(1),
  initial_vector: z.string().min(1),
});
export type EncryptedFlowRequest = z.infer<typeof encryptedFlowRequestSchema>;

/** What is inside once opened. `action` is "ping", "INIT", "data_exchange" or "BACK". */
export const flowRequestSchema = z.object({
  version: z.string().optional(),
  action: z.string(),
  screen: z.string().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  flow_token: z.string().optional(),
});
export type FlowRequest = z.infer<typeof flowRequestSchema>;

export interface DecryptedFlowRequest {
  /** The JSON Meta sent; check it with `flowRequestSchema`. */
  body: unknown;
  /** Needed to seal the answer. */
  aesKey: Buffer;
  iv: Buffer;
}

/** The request could not be opened: wrong key, changed data, or not JSON. Answer 421. */
export class FlowDecryptError extends Error {
  override name = 'FlowDecryptError';
}

/** `WHATSAPP_FLOW_PRIVATE_KEY` is not a private key we can read. */
export class FlowKeyError extends Error {
  override name = 'FlowKeyError';
}

const TAG_BYTES = 16;
const AES_KEY_BYTES = 16;

/** The private key from the environment, where its line breaks may be written as `\n`. */
export function flowPrivateKey(value: string): KeyObject {
  try {
    return createPrivateKey(value.replaceAll('\\n', '\n').trim());
  } catch {
    // The cause is left out: it can quote part of the key.
    throw new FlowKeyError('WHATSAPP_FLOW_PRIVATE_KEY is not a readable PEM private key.');
  }
}

export function decryptFlowRequest(
  request: EncryptedFlowRequest,
  privateKey: KeyObject,
): DecryptedFlowRequest {
  try {
    const aesKey = privateDecrypt(
      { key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      Buffer.from(request.encrypted_aes_key, 'base64'),
    );
    if (aesKey.length !== AES_KEY_BYTES) throw new Error('Unexpected AES key length.');
    const iv = Buffer.from(request.initial_vector, 'base64');
    const sealed = Buffer.from(request.encrypted_flow_data, 'base64');
    if (sealed.length <= TAG_BYTES) throw new Error('Nothing sealed.');
    const decipher = createDecipheriv('aes-128-gcm', aesKey, iv, { authTagLength: TAG_BYTES });
    decipher.setAuthTag(sealed.subarray(sealed.length - TAG_BYTES));
    const plain = Buffer.concat([
      decipher.update(sealed.subarray(0, sealed.length - TAG_BYTES)),
      decipher.final(),
    ]);
    return { body: JSON.parse(plain.toString('utf8')) as unknown, aesKey, iv };
  } catch {
    throw new FlowDecryptError('This form request cannot be opened with our key.');
  }
}

/** Seals our answer for the request it came with; the result is the whole response body. */
export function encryptFlowResponse(response: unknown, aesKey: Buffer, iv: Buffer): string {
  const flipped = Buffer.from(iv.map((byte) => ~byte & 0xff));
  const cipher = createCipheriv('aes-128-gcm', aesKey, flipped, { authTagLength: TAG_BYTES });
  return Buffer.concat([
    cipher.update(JSON.stringify(response), 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64');
}
