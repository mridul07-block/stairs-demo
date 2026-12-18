import { describe, expect, it } from 'vitest';
import { clientOptions } from './client';

const LOCAL = 'postgresql://postgres:postgres@127.0.0.1:55322/postgres';
const HOSTED =
  'postgresql://postgres.ref:secret@aws-1-ap-south-1.pooler.supabase.com:6543/postgres';

describe('how the database client is opened', () => {
  it('keeps no prepared statements, as the shared pooler needs', () => {
    for (const url of [LOCAL, HOSTED]) {
      const options = clientOptions(url, { max: 1, idleTimeoutSeconds: 20 });
      expect(options.prepare).toBe(false);
      expect(options.max).toBe(1);
      expect(options.idle_timeout).toBe(20);
    }
  });

  it('encrypts the connection to any address that is not this machine', () => {
    expect(clientOptions(HOSTED).ssl).toBe('require');
    expect('ssl' in clientOptions(LOCAL)).toBe(false);
    expect('ssl' in clientOptions('postgresql://u:p@localhost:5432/db')).toBe(false);
  });

  it('leaves an address alone when it says itself how to encrypt', () => {
    expect('ssl' in clientOptions(`${HOSTED}?sslmode=verify-full`)).toBe(false);
  });
});
