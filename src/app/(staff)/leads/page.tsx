import type { Metadata } from 'next';
import { requireAction } from '@/modules/access';
import { Coming } from '@/ui/coming';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'Leads' };

export default async function Page() {
  await requireAction('leads.view');
  return (
    <>
      <PageHead title="Leads" sub="People who asked about STAIRS but have not bought yet" />
      <Coming
        what="The board from new chat to paid, with each chat and where the person came from."
        step="7"
      />
    </>
  );
}
