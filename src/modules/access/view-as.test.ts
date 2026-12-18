import { describe, expect, it } from 'vitest';
import { readViewAs, signViewAs } from './view-as';

const secret = 'a'.repeat(32);
const owner = '11111111-1111-4111-8111-111111111111';
const otherOwner = '22222222-2222-4222-8222-222222222222';
const physio = '33333333-3333-4333-8333-333333333333';
const coach = '44444444-4444-4444-8444-444444444444';

describe('view as cookie', () => {
  it('reads back the person it was signed for', () => {
    expect(readViewAs(secret, owner, signViewAs(secret, owner, physio))).toBe(physio);
  });

  it('refuses a cookie signed for another login', () => {
    expect(readViewAs(secret, otherOwner, signViewAs(secret, owner, physio))).toBeNull();
  });

  it('refuses a cookie whose person was changed by hand', () => {
    const [, mark] = signViewAs(secret, owner, physio).split('.');
    expect(readViewAs(secret, owner, `${coach}.${mark ?? ''}`)).toBeNull();
  });

  it('refuses a cookie signed with another secret, and anything malformed', () => {
    expect(readViewAs('b'.repeat(32), owner, signViewAs(secret, owner, physio))).toBeNull();
    expect(readViewAs(secret, owner, undefined)).toBeNull();
    expect(readViewAs(secret, owner, 'not-a-cookie')).toBeNull();
    expect(readViewAs(secret, owner, `${physio}.x.y`)).toBeNull();
    expect(readViewAs(undefined, owner, signViewAs(secret, owner, physio))).toBeNull();
  });
});
