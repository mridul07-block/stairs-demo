import {
  constants,
  createCipheriv,
  createDecipheriv,
  generateKeyPairSync,
  publicEncrypt,
  randomBytes,
  type KeyObject,
} from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decryptFlowRequest,
  encryptedFlowRequestSchema,
  encryptFlowResponse,
  FlowDecryptError,
  FlowKeyError,
  flowPrivateKey,
  flowRequestSchema,
} from './flow-crypto';

const ours = generateKeyPairSync('rsa', { modulusLength: 2048 });
const someoneElse = generateKeyPairSync('rsa', { modulusLength: 2048 });

/** Seals a request the way Meta does. */
function sealAsMeta(body: unknown, publicKey: KeyObject) {
  const aesKey = randomBytes(16);
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-128-gcm', aesKey, iv);
  const sealed = Buffer.concat([
    cipher.update(JSON.stringify(body), 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  const request = {
    encrypted_flow_data: sealed.toString('base64'),
    encrypted_aes_key: publicEncrypt(
      { key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      aesKey,
    ).toString('base64'),
    initial_vector: iv.toString('base64'),
  };
  return { request, aesKey, iv };
}

/** Opens our answer the way Meta does: same key, the IV with every bit flipped. */
function openAsMeta(answer: string, aesKey: Buffer, iv: Buffer): unknown {
  const sealed = Buffer.from(answer, 'base64');
  const decipher = createDecipheriv(
    'aes-128-gcm',
    aesKey,
    Buffer.from(iv.map((byte) => byte ^ 0xff)),
  );
  decipher.setAuthTag(sealed.subarray(sealed.length - 16));
  const plain = Buffer.concat([
    decipher.update(sealed.subarray(0, sealed.length - 16)),
    decipher.final(),
  ]);
  return JSON.parse(plain.toString('utf8')) as unknown;
}

const sample = {
  version: '3.0',
  action: 'data_exchange',
  screen: 'PICK_TIME',
  data: { day: '2027-01-04' },
  flow_token: 'token-123',
};

describe('form endpoint encryption', () => {
  it('opens a request and seals an answer Meta can open', () => {
    const { request, aesKey, iv } = sealAsMeta(sample, ours.publicKey);
    const opened = decryptFlowRequest(encryptedFlowRequestSchema.parse(request), ours.privateKey);
    expect(opened.body).toEqual(sample);
    expect(flowRequestSchema.parse(opened.body).flow_token).toBe('token-123');
    expect(opened.aesKey.equals(aesKey)).toBe(true);
    expect(opened.iv.equals(iv)).toBe(true);

    const answer = { screen: 'CONFIRM', data: { slot: '10:30' } };
    const sealed = encryptFlowResponse(answer, opened.aesKey, opened.iv);
    expect(sealed).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(openAsMeta(sealed, aesKey, iv)).toEqual(answer);
  });

  it('refuses a payload changed on the way', () => {
    const { request } = sealAsMeta(sample, ours.publicKey);
    const bytes = Buffer.from(request.encrypted_flow_data, 'base64');
    bytes[0] = (bytes[0] ?? 0) ^ 0x01;
    const tampered = { ...request, encrypted_flow_data: bytes.toString('base64') };
    expect(() => decryptFlowRequest(tampered, ours.privateKey)).toThrow(FlowDecryptError);
  });

  it('refuses a changed IV, and data too short to hold a tag', () => {
    const { request } = sealAsMeta(sample, ours.publicKey);
    const otherIv = { ...request, initial_vector: randomBytes(16).toString('base64') };
    expect(() => decryptFlowRequest(otherIv, ours.privateKey)).toThrow(FlowDecryptError);
    const short = { ...request, encrypted_flow_data: Buffer.alloc(8).toString('base64') };
    expect(() => decryptFlowRequest(short, ours.privateKey)).toThrow(FlowDecryptError);
  });

  it('refuses a request sealed for another key', () => {
    const { request } = sealAsMeta(sample, someoneElse.publicKey);
    expect(() => decryptFlowRequest(request, ours.privateKey)).toThrow(FlowDecryptError);
  });

  it('refuses sealed data that is not JSON', () => {
    const aesKey = randomBytes(16);
    const iv = randomBytes(16);
    const cipher = createCipheriv('aes-128-gcm', aesKey, iv);
    const sealed = Buffer.concat([cipher.update('not json'), cipher.final(), cipher.getAuthTag()]);
    const request = {
      encrypted_flow_data: sealed.toString('base64'),
      encrypted_aes_key: publicEncrypt(
        { key: ours.publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
        aesKey,
      ).toString('base64'),
      initial_vector: iv.toString('base64'),
    };
    expect(() => decryptFlowRequest(request, ours.privateKey)).toThrow(FlowDecryptError);
  });
});

describe('form private key', () => {
  const pem = ours.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

  it('reads a PEM with real line breaks, or with them written as \\n', () => {
    const { request } = sealAsMeta(sample, ours.publicKey);
    const oneLine = pem.trim().replaceAll('\n', '\\n');
    expect(oneLine).not.toContain('\n');
    for (const value of [pem, oneLine]) {
      expect(decryptFlowRequest(request, flowPrivateKey(value)).body).toEqual(sample);
    }
  });

  it('says so when the value is not a key, without repeating it', () => {
    expect(() => flowPrivateKey('not-a-key')).toThrow(FlowKeyError);
    expect(() => flowPrivateKey('not-a-key')).not.toThrow(/not-a-key/);
  });
});

describe('form request envelope', () => {
  it('refuses a body with a part missing', () => {
    expect(encryptedFlowRequestSchema.safeParse({ encrypted_flow_data: 'abc' }).success).toBe(
      false,
    );
    expect(encryptedFlowRequestSchema.safeParse(null).success).toBe(false);
  });
});
