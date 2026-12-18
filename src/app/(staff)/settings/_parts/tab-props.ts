import type { SearchParams } from '@/lib/params';
import type { CurrentUser } from '@/modules/access';

/** What every tab of the Settings screen is given. */
export interface TabProps {
  user: CurrentUser;
  params: SearchParams;
  /** The address of the Settings screen. */
  path: string;
}
