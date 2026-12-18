import type { IconName } from '@/ui/icon';
import type { Role } from './roles';

/**
 * Who may do what: the one list every screen, read and write checks. A role not named beside an
 * action cannot do it. Menus are built from this list too, so a role never sees a section it
 * cannot open.
 */
export const PERMISSIONS = {
  'home.view': ['owner'],
  'today.view': ['branch_manager', 'front_desk'],
  'my_day.view': ['physio', 'coach'],
  'calendar.view': ['owner', 'branch_manager', 'front_desk', 'physio', 'coach'],
  'clients.view': ['owner', 'branch_manager', 'front_desk'],
  'my_clients.view': ['physio', 'coach'],
  'packages.view': ['owner', 'branch_manager', 'front_desk'],
  'leads.view': ['owner', 'branch_manager', 'front_desk', 'marketing'],
  'marketing.view': ['owner', 'marketing'],
  'team.view': ['owner', 'branch_manager'],
  'my_figures.view': ['physio', 'coach'],
  'settings.view': ['owner'],
  /** Form answers, session notes and pain scores. Marketing and the front desk never get these. */
  'health.read': ['owner', 'branch_manager', 'physio', 'coach'],
  /** See the app as another person. Checked against the person signed in, never the one shown. */
  'view_as.use': ['owner'],

  // What people may change.
  'clients.edit': ['owner', 'branch_manager', 'front_desk'],
  'visits.book': ['owner', 'branch_manager', 'front_desk'],
  'visits.cancel': ['owner', 'branch_manager', 'front_desk'],
  /** Check in, start, finish and no-show. Physios and coaches only for their own visits. */
  'visits.step': ['owner', 'branch_manager', 'front_desk', 'physio', 'coach'],
  'packages.sell': ['owner', 'branch_manager', 'front_desk'],
  'payments.take': ['owner', 'branch_manager', 'front_desk'],
  /** Let a client off a fee, or give a session back. Always with a reason and a name. */
  'fees.waive': ['owner', 'branch_manager'],
  'notes.write': ['physio', 'coach'],
  /** Reply in a chat, take it over from the bot, move a lead along. */
  'leads.work': ['owner', 'branch_manager', 'front_desk'],
  'team.edit': ['owner', 'branch_manager'],
  /** Services, prices and what a package contains. */
  'catalogue.edit': ['owner'],
  'settings.edit': ['owner'],
} as const satisfies Record<string, readonly Role[]>;

export type Action = keyof typeof PERMISSIONS;

export function can(role: Role, action: Action): boolean {
  const allowed: readonly Role[] = PERMISSIONS[action];
  return allowed.includes(role);
}

export interface Section {
  key: string;
  label: string;
  path: string;
  icon: IconName;
  action: Action;
}

/** Every section of the staff app, in menu order. */
export const SECTIONS: readonly Section[] = [
  { key: 'home', label: 'Home', path: '/home', icon: 'home', action: 'home.view' },
  { key: 'today', label: 'Today', path: '/today', icon: 'today', action: 'today.view' },
  { key: 'my-day', label: 'My day', path: '/my-day', icon: 'today', action: 'my_day.view' },
  {
    key: 'calendar',
    label: 'Calendar',
    path: '/calendar',
    icon: 'calendar',
    action: 'calendar.view',
  },
  { key: 'clients', label: 'Clients', path: '/clients', icon: 'clients', action: 'clients.view' },
  {
    key: 'my-clients',
    label: 'My clients',
    path: '/my-clients',
    icon: 'clients',
    action: 'my_clients.view',
  },
  {
    key: 'packages',
    label: 'Packages',
    path: '/packages',
    icon: 'packages',
    action: 'packages.view',
  },
  { key: 'leads', label: 'Leads', path: '/leads', icon: 'leads', action: 'leads.view' },
  {
    key: 'marketing',
    label: 'Marketing',
    path: '/marketing',
    icon: 'marketing',
    action: 'marketing.view',
  },
  { key: 'team', label: 'Team', path: '/team', icon: 'team', action: 'team.view' },
  {
    key: 'my-figures',
    label: 'My figures',
    path: '/my-figures',
    icon: 'figures',
    action: 'my_figures.view',
  },
  {
    key: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: 'settings',
    action: 'settings.view',
  },
];

/** The screen each role lands on: the one that answers "what needs me now". */
const LANDING: Record<Role, string> = {
  owner: 'home',
  branch_manager: 'today',
  front_desk: 'today',
  physio: 'my-day',
  coach: 'my-day',
  marketing: 'marketing',
};

/** The sections a role may open, its landing screen first. */
export function menuFor(role: Role): Section[] {
  const allowed = SECTIONS.filter((section) => can(role, section.action));
  const first = allowed.find((section) => section.key === LANDING[role]);
  return first ? [first, ...allowed.filter((section) => section !== first)] : allowed;
}

export function homePath(role: Role): string {
  return menuFor(role)[0]?.path ?? '/sign-in';
}
