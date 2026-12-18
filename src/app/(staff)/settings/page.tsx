import type { Metadata } from 'next';
import { requireAction } from '@/modules/access';
import { Coming } from '@/ui/coming';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'Settings' };

export default async function Page() {
  await requireAction('settings.view');
  return (
    <>
      <PageHead title="Settings" sub="Branches, services, prices, team and rules" />
      <Coming
        what="Branches, services, prices, staff, rosters, cancellation notice, fees and reminder timing."
        step="4 and 7b"
      />
    </>
  );
}
