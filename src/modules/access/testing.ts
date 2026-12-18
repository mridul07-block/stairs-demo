import type { Actor } from './actor';
import type { Role } from './roles';
import type { CurrentUser } from './session';

/** A signed-in person for tests: no database row needed, only a role and where they work. */
export function testUser(role: Role, branchIds: string[] = [], id = 'x'): CurrentUser {
  const person = { id, fullName: role, role, title: role, branchIds };
  return { actor: person, staff: person, role, viewingAs: false };
}

export function testActor(role: Role, branchIds: string[] = [], id = 'x'): Actor {
  return { kind: 'staff', user: testUser(role, branchIds, id) };
}
