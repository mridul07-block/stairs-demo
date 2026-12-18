import { describe, expect, it } from 'vitest';
import { readTarget } from './target';

const local = 'postgresql://postgres:postgres@127.0.0.1:55322/postgres';
const hosted =
  'postgresql://postgres.abc:secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres';

describe('which database a command may write to', () => {
  it('refuses to run without being told', () => {
    expect(() => readTarget([], local)).toThrow(/--target/);
    expect(() => readTarget(['--target'], local)).toThrow(/--target/);
    expect(() => readTarget(['--target', 'production'], local)).toThrow(/--target/);
  });

  it('accepts a target that matches the address', () => {
    expect(readTarget(['--target', 'local'], local)).toBe('local');
    expect(readTarget(['--target', 'hosted'], hosted)).toBe('hosted');
  });

  it('refuses a target that does not match the address', () => {
    expect(() => readTarget(['--target', 'local'], hosted)).toThrow(/hosted database/);
    expect(() => readTarget(['--target', 'hosted'], local)).toThrow(/this PC/);
  });

  it('refuses when there is no address', () => {
    expect(() => readTarget(['--target', 'local'], undefined)).toThrow(/DATABASE_URL/);
  });
});
