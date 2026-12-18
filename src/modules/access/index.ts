/** Who may do what. Screens use this module through this file, or its actions file. */
export { ROLES, ROLE_LABEL, type Role } from './roles';
export {
  can,
  homePath,
  menuFor,
  PERMISSIONS,
  SECTIONS,
  type Action,
  type Section,
} from './permissions';
export {
  AccessDeniedError,
  assertCan,
  currentUser,
  requireAction,
  requireUser,
  type CurrentUser,
} from './session';
export { viewAsChoices, type StaffPerson } from './queries';
export { attempt } from './attempt';
export { actorStaffId, assertActor, inBranch, SYSTEM, type Actor } from './actor';
