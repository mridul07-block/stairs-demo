import { afterEach, describe, expect, it, vi } from 'vitest';
import { serverEnv } from './env';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('serverEnv', () => {
  it('accepts a Postgres address and reads it back', () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://postgres:postgres@127.0.0.1:55322/postgres');
    expect(serverEnv().DATABASE_URL).toContain('55322');
  });

  it('refuses a database address that is not Postgres', () => {
    vi.stubEnv('DATABASE_URL', 'https://example.com/db');
    expect(() => serverEnv()).toThrow();
  });

  it('refuses a jobs secret shorter than 32 characters', () => {
    vi.stubEnv('JOBS_SECRET', 'too-short');
    expect(() => serverEnv()).toThrow();
  });
});
