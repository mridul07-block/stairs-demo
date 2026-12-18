import { STAFF_ROLES } from '@/db/schema';

export const ROLES = STAFF_ROLES;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  branch_manager: 'Branch manager',
  front_desk: 'Front desk',
  physio: 'Physio',
  coach: 'Coach',
  marketing: 'Marketing',
};
