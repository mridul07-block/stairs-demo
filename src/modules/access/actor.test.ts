import { describe, expect, it } from 'vitest';
import { assertActor, inBranch, SYSTEM, type Actor } from './actor';
import type { Role } from './roles';
import type { CurrentUser } from './session';

function user(role: Role, branchIds: string[] = []): CurrentUser {
  const staff = { id: `id-${role}`, fullName: role, role, title: role, branchIds };
  return { actor: staff, staff, role, viewingAs: false };
}
const staff = (role: Role, branchIds: string[] = []): Actor => ({
  kind: 'staff',
  user: user(role, branchIds),
});

describe('who may write', () => {
  it('lets the front desk book in its own branch only', () => {
    expect(() => {
      assertActor(staff('front_desk', ['a']), 'visits.book', { branchId: 'a' });
    }).not.toThrow();
    expect(() => {
      assertActor(staff('front_desk', ['a']), 'visits.book', { branchId: 'b' });
    }).toThrow('Not allowed');
  });

  it('lets the owner work in any branch', () => {
    expect(inBranch(user('owner'), 'anything')).toBe(true);
    expect(() => {
      assertActor(staff('owner'), 'fees.waive', { branchId: 'b' });
    }).not.toThrow();
  });

  it('refuses the front desk a waiver and marketing a booking', () => {
    expect(() => {
      assertActor(staff('front_desk', ['a']), 'fees.waive', { branchId: 'a' });
    }).toThrow('Not allowed');
    expect(() => {
      assertActor(staff('marketing'), 'visits.book', { branchId: 'a' });
    }).toThrow('Not allowed');
  });

  it('lets a client book and cancel for themself and nobody else', () => {
    const me: Actor = { kind: 'client', clientId: 'c1' };
    expect(() => {
      assertActor(me, 'visits.book', { clientId: 'c1', branchId: 'a' });
    }).not.toThrow();
    expect(() => {
      assertActor(me, 'visits.cancel', { clientId: 'c2' });
    }).toThrow('Not allowed');
    expect(() => {
      assertActor(me, 'visits.book');
    }).toThrow('Not allowed');
    expect(() => {
      assertActor(me, 'fees.waive', { clientId: 'c1' });
    }).toThrow('Not allowed');
  });

  it('lets the app do its own timed work', () => {
    expect(() => {
      assertActor(SYSTEM, 'visits.cancel');
    }).not.toThrow();
  });
});
