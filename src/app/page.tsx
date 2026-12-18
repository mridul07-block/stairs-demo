import { redirect } from 'next/navigation';
import { homePath, requireUser } from '@/modules/access';

/** The front door: each role goes to its own first screen. */
export default async function FrontDoor() {
  const user = await requireUser();
  redirect(homePath(user.role));
}
