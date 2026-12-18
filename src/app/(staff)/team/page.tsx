import type { Metadata } from 'next';
import { requireAction } from '@/modules/access';
import { Coming } from '@/ui/coming';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'Team' };

export default async function Page() {
  await requireAction('team.view');
  return (
    <>
      <PageHead title="Team" sub="How full each branch is, and the weeks ahead" />
      <Coming
        what="Branch fullness against the 80% mark, each person beside the branch average, and the next four weeks."
        step="7"
      />
    </>
  );
}
