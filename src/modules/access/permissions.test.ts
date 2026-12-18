import { describe, expect, it } from 'vitest';
import { can, homePath, menuFor, PERMISSIONS, SECTIONS, type Action } from './permissions';
import { ROLES, type Role } from './roles';

/**
 * The whole table, written out a second time on purpose. A new action, or a role added to an
 * old one, fails here until someone decides it for all six roles.
 */
const EXPECTED: Record<Action, Record<Role, boolean>> = {
  'home.view': row('owner'),
  'today.view': row('branch_manager', 'front_desk'),
  'my_day.view': row('physio', 'coach'),
  'calendar.view': row('owner', 'branch_manager', 'front_desk', 'physio', 'coach'),
  'clients.view': row('owner', 'branch_manager', 'front_desk'),
  'my_clients.view': row('physio', 'coach'),
  'packages.view': row('owner', 'branch_manager', 'front_desk'),
  'leads.view': row('owner', 'branch_manager', 'front_desk', 'marketing'),
  'marketing.view': row('owner', 'marketing'),
  'team.view': row('owner', 'branch_manager'),
  'my_figures.view': row('physio', 'coach'),
  'settings.view': row('owner'),
  'health.read': row('owner', 'branch_manager', 'physio', 'coach'),
  'view_as.use': row('owner'),
  'clients.edit': row('owner', 'branch_manager', 'front_desk'),
  'visits.book': row('owner', 'branch_manager', 'front_desk'),
  'visits.cancel': row('owner', 'branch_manager', 'front_desk'),
  'visits.step': row('owner', 'branch_manager', 'front_desk', 'physio', 'coach'),
  'packages.sell': row('owner', 'branch_manager', 'front_desk'),
  'payments.take': row('owner', 'branch_manager', 'front_desk'),
  'fees.waive': row('owner', 'branch_manager'),
  'notes.write': row('physio', 'coach'),
  'leads.work': row('owner', 'branch_manager', 'front_desk'),
  'team.edit': row('owner', 'branch_manager'),
  'catalogue.edit': row('owner'),
  'settings.edit': row('owner'),
};

function row(...allowed: Role[]): Record<Role, boolean> {
  return Object.fromEntries(ROLES.map((role) => [role, allowed.includes(role)])) as Record<
    Role,
    boolean
  >;
}

describe('permissions', () => {
  it('has a decision for every action and every role', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual(Object.keys(PERMISSIONS).sort());
    for (const action of Object.keys(PERMISSIONS) as Action[]) {
      for (const role of ROLES) {
        expect(can(role, action), `${role} / ${action}`).toBe(EXPECTED[action][role]);
      }
    }
  });

  it('never lets marketing or the front desk read health data', () => {
    expect(can('marketing', 'health.read')).toBe(false);
    expect(can('front_desk', 'health.read')).toBe(false);
  });

  it('lets only the owner use View as', () => {
    expect(ROLES.filter((role) => can(role, 'view_as.use'))).toEqual(['owner']);
  });
});

describe('menus', () => {
  const labels = (role: Role) => menuFor(role).map((section) => section.label);

  it('gives each role the menu in the product spec, landing screen first', () => {
    expect(labels('owner')).toEqual([
      'Home',
      'Calendar',
      'Clients',
      'Packages',
      'Leads',
      'Marketing',
      'Team',
      'Settings',
    ]);
    expect(labels('branch_manager')).toEqual([
      'Today',
      'Calendar',
      'Clients',
      'Packages',
      'Leads',
      'Team',
    ]);
    expect(labels('front_desk')).toEqual(['Today', 'Calendar', 'Clients', 'Packages', 'Leads']);
    expect(labels('physio')).toEqual(['My day', 'Calendar', 'My clients', 'My figures']);
    expect(labels('coach')).toEqual(labels('physio'));
    expect(labels('marketing')).toEqual(['Marketing', 'Leads']);
  });

  it('sends each role to its own first screen', () => {
    expect(homePath('owner')).toBe('/home');
    expect(homePath('front_desk')).toBe('/today');
    expect(homePath('coach')).toBe('/my-day');
    expect(homePath('marketing')).toBe('/marketing');
  });

  it('shows no section to a role that cannot open it', () => {
    for (const role of ROLES) {
      for (const section of menuFor(role)) expect(can(role, section.action)).toBe(true);
    }
    expect(new Set(SECTIONS.map((section) => section.path)).size).toBe(SECTIONS.length);
  });
});
